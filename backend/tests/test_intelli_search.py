import unittest
import asyncio
from pydantic import ValidationError

from app.features.intelli_search.schemas import ChatRequest, ChatResponse, SourceInfo
from app.features.intelli_search.ollama_client import OllamaClient


class TestIntelliSearch(unittest.TestCase):
    def test_chat_request_validation(self):
        # Valid request
        req = ChatRequest(message="What critical alerts happened today?")
        self.assertEqual(req.message, "What critical alerts happened today?")

        # Empty string should fail validation
        with self.assertRaises(ValidationError):
            ChatRequest(message="")

    def test_ollama_client_unreachable_graceful_error(self):
        async def _run():
            client = OllamaClient(base_url="http://127.0.0.1:59999", timeout=0.5)
            return await client.generate_response(
                system_prompt="Test system prompt",
                user_message="Test user question"
            )

        result = asyncio.run(_run())
        self.assertFalse(result["success"])
        self.assertEqual(result["answer"], "")
        self.assertTrue(
            "unavailable" in result["error"].lower() or "timed out" in result["error"].lower(),
            f"Unexpected error string: {result['error']}"
        )

    def test_source_info_schema(self):
        info = SourceInfo(type="alerts", count=7)
        self.assertEqual(info.type, "alerts")
        self.assertEqual(info.count, 7)
        resp = ChatResponse(answer="Sample answer", sources=[info], error=None)
        self.assertEqual(len(resp.sources), 1)
        self.assertEqual(resp.sources[0].count, 7)


if __name__ == "__main__":
    unittest.main()
