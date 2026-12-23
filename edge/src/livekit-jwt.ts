export const HARD_SESSION_TTL_SECONDS = 45;

export interface LiveKitVideoGrant {
  roomJoin: boolean;
  room: string;
  canPublish: boolean;
  canSubscribe: boolean;
  canPublishData: boolean;
}

export interface LiveKitJwtClaims {
  iss: string;
  sub: string;
  jti: string;
  iat: number;
  nbf: number;
  exp: number;
  video: LiveKitVideoGrant;
}

export interface MintLiveKitTokenInput {
  apiKey: string;
  apiSecret: string;
  room: string;
  identity: string;
  nowSec?: number;
  requestedTtlSec?: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function encodeJsonBase64Url(value: unknown): string {
  const json = JSON.stringify(value);
  return toBase64Url(new TextEncoder().encode(json));
}

export function decodeBase64UrlToBytes(segment: string): Uint8Array {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function mintLiveKitToken(input: MintLiveKitTokenInput): Promise<{
  token: string;
  claims: LiveKitJwtClaims;
  ttlSeconds: number;
}> {
  const apiKey = input.apiKey.trim();
  const apiSecret = input.apiSecret.trim();
  if (!apiKey || !apiSecret) {
    throw new Error("livekit_credentials_missing");
  }

  const nowSec = Math.floor(input.nowSec ?? Date.now() / 1000);
  // Hard 45-second kick invariant regardless of requested TTL
  const ttlSeconds = Math.max(
    1,
    Math.min(HARD_SESSION_TTL_SECONDS, Math.floor(input.requestedTtlSec ?? HARD_SESSION_TTL_SECONDS)),
  );

  const claims: LiveKitJwtClaims = {
    iss: apiKey,
    sub: input.identity,
    jti: `${input.identity}-${nowSec}-${crypto.randomUUID().slice(0, 8)}`,
    iat: nowSec,
    nbf: nowSec,
    exp: nowSec + ttlSeconds,
    video: {
      roomJoin: true,
      room: input.room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    },
  };

  const headerPart = encodeJsonBase64Url({ alg: "HS256", typ: "JWT" });
  const payloadPart = encodeJsonBase64Url(claims);
  const signingInput = `${headerPart}.${payloadPart}`;

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(signingInput)),
  );

  return {
    token: `${signingInput}.${toBase64Url(signature)}`,
    claims,
    ttlSeconds,
  };
}

export async function verifyLiveKitToken(
  token: string,
  apiSecret: string,
): Promise<{ valid: boolean; claims: LiveKitJwtClaims | null }> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return { valid: false, claims: null };
  }
  const [headerPart, payloadPart, sigPart] = parts;
  if (!headerPart || !payloadPart || !sigPart) {
    return { valid: false, claims: null };
  }

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );

  const sigBytes = decodeBase64UrlToBytes(sigPart);
  const sigCopy = new Uint8Array(sigBytes.length);
  sigCopy.set(sigBytes);
  const signingBytes = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  const valid = await crypto.subtle.verify("HMAC", cryptoKey, sigCopy, signingBytes);
  if (!valid) {
    return { valid: false, claims: null };
  }

  const claimsJson = new TextDecoder().decode(decodeBase64UrlToBytes(payloadPart));
  const claims = JSON.parse(claimsJson) as LiveKitJwtClaims;
  return { valid: true, claims };
}
