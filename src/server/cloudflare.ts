import type { AppEnv } from './env.js';

export interface CfHostnameStatus {
  mode: 'cloudflare' | 'manual';
  cfHostnameId: string | null;
  status: string;
  txtName: string | null;
  txtValue: string | null;
}

interface CfApiResponse {
  success: boolean;
  errors?: Array<{ message?: string }>;
  result?: {
    id?: string;
    hostname?: string;
    status?: string;
    ownership_verification?: {
      name?: string;
      value?: string;
    };
    ssl?: {
      status?: string;
    };
  };
}

export function isCloudflareConfigured(env: AppEnv): boolean {
  return Boolean(env.CF_ZONE_ID?.trim() && env.CF_API_TOKEN?.trim());
}

export async function provisionCustomHostname(
  env: AppEnv,
  hostname: string,
): Promise<CfHostnameStatus> {
  if (!isCloudflareConfigured(env)) {
    return {
      mode: 'manual',
      cfHostnameId: null,
      status: 'manual',
      txtName: null,
      txtValue: null,
    };
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.CF_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        hostname,
        ssl: {
          method: 'txt',
          type: 'dv',
          settings: {
            min_tls_version: '1.2',
          },
        },
      }),
    },
  );

  const data = (await res.json()) as CfApiResponse;
  if (!res.ok || !data.success || !data.result) {
    const errMsg = data.errors?.[0]?.message ?? `Cloudflare API error (${res.status})`;
    throw new Error(errMsg);
  }

  return {
    mode: 'cloudflare',
    cfHostnameId: data.result.id ?? null,
    status: data.result.ssl?.status || data.result.status || 'pending',
    txtName: data.result.ownership_verification?.name ?? null,
    txtValue: data.result.ownership_verification?.value ?? null,
  };
}

export async function getCustomHostnameStatus(
  env: AppEnv,
  cfHostnameId: string | null,
): Promise<CfHostnameStatus> {
  if (!isCloudflareConfigured(env) || !cfHostnameId) {
    return {
      mode: isCloudflareConfigured(env) ? 'cloudflare' : 'manual',
      cfHostnameId,
      status: cfHostnameId ? 'pending' : 'manual',
      txtName: null,
      txtValue: null,
    };
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames/${cfHostnameId}`,
    {
      headers: {
        Authorization: `Bearer ${env.CF_API_TOKEN}`,
      },
    },
  );
  const data = (await res.json()) as CfApiResponse;
  if (!res.ok || !data.success || !data.result) {
    return {
      mode: 'cloudflare',
      cfHostnameId,
      status: 'unknown',
      txtName: null,
      txtValue: null,
    };
  }

  return {
    mode: 'cloudflare',
    cfHostnameId: data.result.id ?? cfHostnameId,
    status:
      data.result.ssl?.status === 'active'
        ? 'active'
        : data.result.ssl?.status || data.result.status || 'pending',
    txtName: data.result.ownership_verification?.name ?? null,
    txtValue: data.result.ownership_verification?.value ?? null,
  };
}

export async function deleteCustomHostname(
  env: AppEnv,
  cfHostnameId: string | null,
): Promise<void> {
  if (!isCloudflareConfigured(env) || !cfHostnameId) return;
  await fetch(
    `https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/custom_hostnames/${cfHostnameId}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${env.CF_API_TOKEN}`,
      },
    },
  ).catch(() => undefined);
}
