export type PublishPhase =
  | 'idle'
  | 'saving'
  | 'publishing'
  | 'polling'
  | 'published'
  | 'failed';

export interface PublishUi {
  phase: PublishPhase;
  version?: number;
  message?: string;
  artifactUrl?: string;
}
