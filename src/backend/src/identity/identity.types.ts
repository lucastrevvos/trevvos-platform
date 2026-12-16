export interface ExternalIdentity {
  issuer: string;
  subject: string;
  email: string | null;
  displayName: string | null;
}

export interface User {
  id: string;
  email: string | null;
  displayName: string | null;
  createdAt: Date;
  localOwnerKey?: string | null;
}
