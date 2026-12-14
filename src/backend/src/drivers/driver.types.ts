export interface Driver {
  id: string;
  userId: string;
  createdAt: Date;
}

export interface DataSharingAuthorization {
  authorizedAt: Date | null;
  disclosureVersion: string | null;
  revokedAt: Date | null;
}
