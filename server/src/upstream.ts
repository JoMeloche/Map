import { ApiError } from "./errors.ts";

export interface UpstreamAnswer {
  status: number;
  body: any;
}

/** Calls the routing or search engine. Failures never mention what was asked. */
export async function callUpstream(name: string, url: string, init?: RequestInit): Promise<UpstreamAnswer> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
    return { status: response.status, body: await response.json() };
  } catch {
    throw new ApiError("upstream_unavailable", `The ${name} service is not available`);
  }
}
