const authJwtHeader = "set-auth-jwt";

let bearerJwt: string | undefined;
let bearerJwtGeneration = 0;

export function authJwtGeneration(): number {
  return bearerJwtGeneration;
}

export function captureAuthJwt(response: Response, generation?: number): void {
  if (generation !== undefined && generation !== bearerJwtGeneration) return;
  const jwt = response.headers.get(authJwtHeader)?.trim();
  if (jwt) {
    bearerJwt = jwt;
  }
}

export function clearAuthJwt(generation?: number): void {
  if (generation !== undefined && generation !== bearerJwtGeneration) return;
  bearerJwt = undefined;
  bearerJwtGeneration += 1;
}

export function hasAuthJwt(): boolean {
  return bearerJwt !== undefined;
}

export function applyAuthJwt(headers: Headers): void {
  if (bearerJwt) {
    headers.set("Authorization", `Bearer ${bearerJwt}`);
  }
}
