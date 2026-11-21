// Which server this is: production, staging or dev. PB_STAGE is set by the server's env file (staging sets it to
// staging); with no PB_STAGE a production build is production. Test tools (the issuer simulator) never run in production.
export type Stage = 'production' | 'staging' | 'dev';
export function stageOf(e: { PB_STAGE?: string; NODE_ENV?: string } = process.env): Stage {
  if (e.PB_STAGE === 'staging' || e.PB_STAGE === 'dev') return e.PB_STAGE;
  if (e.PB_STAGE === 'production') return 'production';
  return e.NODE_ENV === 'production' ? 'production' : 'dev';
}
/** The issuer simulator: test issuer only, and only on staging or a developer's machine. No switch opens it in production. */
export const simulatorAllowed = (stage: Stage, issuerMode: string): boolean => stage !== 'production' && issuerMode === 'fake';
