export const STAGE_FRAME_NAME = "medias-stage";
export const STAGE_READY = "medias-stage-ready";
export const STAGE_DATA = "medias-stage-data";

export interface StageData {
  workspace: string;
  name: string;
  email: string;
  path: string;
}

export function isStageFrame(): boolean {
  return window.parent !== window && window.name === STAGE_FRAME_NAME;
}
