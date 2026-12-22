export interface ArtifactFile {
  path: string;
  content: string | Buffer;
}

export interface PutArtifactInput {
  pageId: string;
  version: number;
  files: ArtifactFile[];
}

export interface PutArtifactResult {
  artifactUrl: string;
}

export abstract class StorageService {
  abstract putArtifact(input: PutArtifactInput): Promise<PutArtifactResult>;
}
