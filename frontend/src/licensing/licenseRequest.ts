/** Portable request data only; never a license or proof of hardware ownership. */
export const MAX_REQUEST_BYTES = 4096;
const FORMAT = 'intelli-license-request';
const MACHINE_ID = /^sha256:[0-9a-f]{64}$/;

export function createLicenseRequest(machineId: string): string {
  if (!MACHINE_ID.test(machineId)) throw new Error('A valid server machine ID is required.');
  return JSON.stringify({ format: FORMAT, version: 1, machine_id: machineId }, null, 2) + '\n';
}

export function parseLicenseRequest(text: string): string {
  if (new TextEncoder().encode(text).length > MAX_REQUEST_BYTES) {
    throw new Error('License request must not exceed 4 KiB.');
  }
  let data: unknown;
  try { data = JSON.parse(text); }
  catch { throw new Error('This is not a valid .lrq request file.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('This is not a valid .lrq request file.');
  }
  const request = data as Record<string, unknown>;
  if (Object.keys(request).sort().join(',') !== 'format,machine_id,version' ||
      request.format !== FORMAT || request.version !== 1 ||
      typeof request.machine_id !== 'string' || !MACHINE_ID.test(request.machine_id)) {
    throw new Error('Unsupported license request. Export a new .lrq file from C2.');
  }
  return request.machine_id;
}
