/** Pulls the most useful message out of an API error. For a rejected rule graph
 * (HTTP 400, `detail = {message, errors[]}`) it appends the first validation
 * error, so a toast says WHY instead of only "Rule graph failed validation". */
export function extractErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail) {
    const message = (detail as { message?: unknown }).message;
    if (typeof message === "string") {
      const errors = (detail as { errors?: unknown }).errors;
      if (Array.isArray(errors) && errors.length > 0) {
        const first = (errors[0] as { message?: unknown })?.message;
        if (typeof first === "string" && first) {
          const more = errors.length - 1;
          return `${message}: ${first}${more > 0 ? ` (+${more} more)` : ""}`;
        }
      }
      return message;
    }
  }
  return (err as { message?: string })?.message || fallback;
}
