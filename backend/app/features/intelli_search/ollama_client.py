import logging
import httpx
from typing import Optional, Dict, Any, List

from app.config import settings

logger = logging.getLogger(__name__)


class OllamaClient:
    def __init__(self, base_url: Optional[str] = None, model: Optional[str] = None, timeout: Optional[float] = None):
        self.base_url = (base_url or settings.OLLAMA_BASE_URL).rstrip("/")
        self.model = model or settings.OLLAMA_MODEL
        self.timeout = timeout or settings.OLLAMA_TIMEOUT_SECONDS

    async def generate_response(self, system_prompt: str, user_message: str) -> Dict[str, Any]:
        """
        Calls Ollama chat endpoint with system prompt and user message.
        Returns a dict: {"success": bool, "answer": str, "error": str | None}
        Never raises uncaught exceptions to caller.
        """
        endpoint = f"{self.base_url}/api/chat"
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message},
            ],
            "options": {
                "num_ctx": 2048,
                # The prompt now asks for 1-3 short sentences (the structured
                # records are already rendered as cards, not in the LLM's own
                # text), so it no longer needs headroom for a long answer —
                # capping generation shorter finishes faster on CPU with no
                # quality loss for this use case.
                "num_predict": 80,
                "temperature": 0.1,
                "top_k": 20,
            },
            "stream": False,
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                logger.info("[OLLAMA_REQUEST] Sending request to %s (model=%s, timeout=%.1fs)", endpoint, self.model, self.timeout)
                response = await client.post(endpoint, json=payload)
                
                # If /api/chat returns 404, fallback to /api/generate
                if response.status_code == 404:
                    fallback_endpoint = f"{self.base_url}/api/generate"
                    fallback_payload = {
                        "model": self.model,
                        "system": system_prompt,
                        "prompt": user_message,
                        "stream": False,
                    }
                    response = await client.post(fallback_endpoint, json=fallback_payload)

                response.raise_for_status()
                data = response.json()

                def _clean_text(raw_text: str) -> str:
                    import re
                    cleaned = re.sub(r"<think>.*?</think>", "", raw_text, flags=re.DOTALL).strip()
                    return cleaned if cleaned else raw_text.strip()

                # Parse /api/chat response structure
                if "message" in data and isinstance(data["message"], dict):
                    content = _clean_text(data["message"].get("content", ""))
                    return {"success": True, "answer": content, "error": None}
                # Parse /api/generate response structure
                elif "response" in data:
                    content = _clean_text(data.get("response", ""))
                    return {"success": True, "answer": content, "error": None}
                else:
                    logger.warning("[ollama_client] Unrecognized Ollama response structure: %s", data)
                    return {
                        "success": False,
                        "answer": "",
                        "error": "Received malformed response from local AI service.",
                    }

        except httpx.ConnectError:
            logger.warning("[ollama_client] Unable to connect to Ollama at %s", self.base_url)
            return {
                "success": False,
                "answer": "",
                "error": "INTELL-I Search AI service is currently unavailable.",
            }
        except httpx.TimeoutException:
            logger.warning("[ollama_client] Ollama request timed out after %.1f seconds", self.timeout)
            return {
                "success": False,
                "answer": "",
                "error": "INTELL-I Search AI service timed out while processing your request.",
            }
        except httpx.HTTPStatusError as exc:
            err_text = exc.response.text.lower()
            logger.warning("[ollama_client] Ollama returned HTTP %s: %s", exc.response.status_code, exc.response.text)
            if "not found" in err_text or exc.response.status_code == 404:
                return {
                    "success": False,
                    "answer": "",
                    "error": f"The configured Ollama model '{self.model}' is unavailable. Please pull the model using 'ollama pull {self.model}'.",
                }
            return {
                "success": False,
                "answer": "",
                "error": f"INTELL-I Search AI service error (HTTP {exc.response.status_code}).",
            }
        except Exception as exc:
            logger.exception("[ollama_client] Unexpected error communicating with Ollama: %s", exc)
            return {
                "success": False,
                "answer": "",
                "error": "INTELL-I Search AI service encountered an internal error.",
            }
