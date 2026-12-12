import { ExternalIdentity, User } from '../identity.types.js';

export const IDENTITY_REPOSITORY = Symbol('IDENTITY_REPOSITORY');

export interface IdentityRepository {
  provision(identity: ExternalIdentity): Promise<User>;
  findById(id: string): Promise<User | undefined>;
}
