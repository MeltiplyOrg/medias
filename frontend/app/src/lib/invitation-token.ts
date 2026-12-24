const INVITATION_TOKEN_MIN_LENGTH = 16;

export function isInvitationToken(token: string | null): token is string {
  return token !== null && token.length >= INVITATION_TOKEN_MIN_LENGTH;
}
