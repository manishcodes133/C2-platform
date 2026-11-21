export function localDateTime(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function quickTimeWindow(hours: number, now = new Date()) {
  return {
    startTime: localDateTime(new Date(now.getTime() - hours * 3_600_000)),
    endTime: localDateTime(now),
  };
}
