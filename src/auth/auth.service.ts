import { assertNotFrozen } from '../platform.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Model } from 'mongoose';
import { AuthPayload, LoginInput, ProfileInput, RegisterInput, ViewPreferencesInput } from './auth.types.js';
import { validateProfilePhoto } from './profile-photo.js';
import { FirebaseIdentityService } from './firebase-identity.service.js';
import { User } from './user.schema.js';

const scrypt = promisify(scryptCallback);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** A session lasts 30 days after it was last renewed; the clients renew it while the person uses Brainy. */
const tokenLifetimeSeconds = 60 * 60 * 24 * 30;

@Injectable()
export class AuthService {
  private readonly secret: string;

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly firebaseIdentity: FirebaseIdentityService,
  ) {
    const configured = process.env.JWT_SECRET;
    if (process.env.NODE_ENV === 'production' && (!configured || configured.length < 32)) {
      throw new Error('JWT_SECRET must contain at least 32 characters in production');
    }
    this.secret = configured || 'brainy-local-development-secret-change-before-deploying';
  }

  async register(input: RegisterInput): Promise<AuthPayload> {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    this.validateCredentials(email, input.password);
    if (name.length < 2 || name.length > 80) {
      throw new BadRequestException('Name must be between 2 and 80 characters');
    }
    const salt = randomBytes(16).toString('hex');
    const hash = (await scrypt(input.password, salt, 64)) as Buffer;
    try {
      const user = await this.users.create({ name, email, passwordHash: `${salt}:${hash.toString('hex')}` });
      return { user, token: this.sign(user.id) };
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  async login(input: LoginInput): Promise<AuthPayload> {
    const email = input.email.trim().toLowerCase();
    const user = await this.users.findOne({ email }).select('+passwordHash').exec();
    if (!user?.passwordHash) throw new UnauthorizedException('Incorrect email or password');
    const [salt, stored] = user.passwordHash.split(':');
    if (!salt || !stored) throw new UnauthorizedException('Incorrect email or password');
    const actual = (await scrypt(input.password, salt, 64)) as Buffer;
    const expected = Buffer.from(stored, 'hex');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      throw new UnauthorizedException('Incorrect email or password');
    }
    this.assertNotBlocked(user);
    return { user, token: this.sign(user.id) };
  }

  async loginWithGoogle(firebaseIdToken: string): Promise<AuthPayload> {
    const identity = await this.firebaseIdentity.verifyGoogleToken(firebaseIdToken);
    let user = await this.users.findOne({ firebaseUid: identity.uid }).exec();
    if (!user) {
      user = await this.users.findOne({ email: identity.email }).exec();
      if (user) {
        if (user.firebaseUid && user.firebaseUid !== identity.uid) {
          throw new ConflictException('This email is linked to another Google account');
        }
        user = await this.users.findOneAndUpdate(
          { _id: user.id, firebaseUid: { $exists: false } },
          { $set: { firebaseUid: identity.uid } },
          { returnDocument: 'after' },
        ).exec() ?? await this.users.findOne({ firebaseUid: identity.uid }).exec();
      } else {
        try {
          user = await this.users.create({
            name: identity.name.slice(0, 80),
            email: identity.email,
            firebaseUid: identity.uid,
          });
        } catch (error: unknown) {
          if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 11000) {
            throw error;
          }
          user = await this.users.findOne({ firebaseUid: identity.uid }).exec();
        }
      }
    }
    if (!user) throw new ConflictException('This email is already linked to another account');
    this.assertNotBlocked(user);
    return { user, token: this.sign(user.id) };
  }

  /** Identifier of a valid, unexpired session token, without reading the database; null otherwise. */
  userIdFromToken(authorization?: string): string | null {
    const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
    const [header, payload, signature] = token?.split('.') ?? [];
    if (!header || !payload || !signature) return null;
    const expected = createHmac('sha256', this.secret).update(`${header}.${payload}`).digest();
    const provided = Buffer.from(signature, 'base64url');
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;
    try {
      const tokenHeader = JSON.parse(Buffer.from(header, 'base64url').toString()) as { alg?: string };
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string; exp?: number };
      return tokenHeader.alg === 'HS256' && typeof claims.sub === 'string' && typeof claims.exp === 'number' && claims.exp > Math.floor(Date.now() / 1000) ? claims.sub : null;
    } catch { return null; }
  }

  async currentUser(authorization?: string): Promise<User> {
    let user: User | null;
    const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new UnauthorizedException('Sign in to continue');
    const [header, payload, signature] = token.split('.');
    if (!header || !payload || !signature) throw new UnauthorizedException('Invalid session');
    const signed = `${header}.${payload}`;
    const expected = createHmac('sha256', this.secret).update(signed).digest();
    const provided = Buffer.from(signature, 'base64url');
    if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      throw new UnauthorizedException('Invalid session');
    }
    try {
      const tokenHeader = JSON.parse(Buffer.from(header, 'base64url').toString()) as { alg?: string };
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: string; exp?: number };
      if (tokenHeader.alg !== 'HS256' || typeof claims.sub !== 'string' ||
          typeof claims.exp !== 'number' || claims.exp <= Math.floor(Date.now() / 1000)) {
        throw new Error('Invalid claims');
      }
      user = await this.users.findById(claims.sub).exec();
      if (!user) throw new Error('Account missing');
    } catch {
      throw new UnauthorizedException('Invalid or expired session');
    }
    this.assertNotBlocked(user);
    // Last activity for the administrator, written at most once an hour.
    if (!user.lastActiveAt || Date.now() - user.lastActiveAt.getTime() > 3_600_000) {
      void this.users.updateOne({ _id: user.id }, { $set: { lastActiveAt: new Date() } }, { timestamps: false }).exec().catch(() => undefined);
    }
    return user;
  }

  /** A fresh 30-day token for a valid session, so a person who keeps using Brainy is never signed out. */
  async renewSession(authorization?: string): Promise<AuthPayload> {
    const user = await this.currentUser(authorization);
    return { user, token: this.sign(user.id) };
  }

  /** A blocked account is refused everywhere, with a message the clients translate. */
  private assertNotBlocked(user: User): void {
    if (user.blocked) throw new UnauthorizedException('This account is blocked. Contact the Brainy administrator');
  }

  /** Where the person left Brainy (last collection, view per collection, page size), kept on the account. */
  async saveViewPreferences(userId: string, input: ViewPreferencesInput): Promise<User> {
    const idPattern = /^[\w-]{1,64}$/;
    const views = new Map<string, string>();
    for (const choice of input.views.slice(-200)) {
      if (!idPattern.test(choice.collectionId) || !idPattern.test(choice.viewId)) throw new BadRequestException('Invalid view preference');
      views.set(choice.collectionId, choice.viewId);
    }
    if (input.lastCollectionId != null && !idPattern.test(input.lastCollectionId)) throw new BadRequestException('Invalid view preference');
    if (input.pageSize != null && ![30, 50, 100].includes(input.pageSize)) throw new BadRequestException('Choose 30, 50 or 100 entries per page');
    const viewPreferences = { lastCollectionId: input.lastCollectionId ?? undefined, pageSize: input.pageSize ?? undefined, views: [...views].map(([collectionId, viewId]) => ({ collectionId, viewId })) };
    const user = await this.users.findByIdAndUpdate(userId, { $set: { viewPreferences } }, { returnDocument: 'after', timestamps: false }).exec();
    if (!user) throw new UnauthorizedException('Invalid session');
    return user;
  }

  async updateProfile(userId: string, input: ProfileInput): Promise<User> {
    const name = input.name.trim();
    if (name.length < 2 || name.length > 80) {
      throw new BadRequestException('Name must be between 2 and 80 characters');
    }
    const optional = (value: string, label: string): string => {
      const cleaned = value.trim();
      if (cleaned.length > 100) throw new BadRequestException(`${label} must be at most 100 characters`);
      return cleaned;
    };
    const list = (values: string[], label: string): string[] => {
      if (values.length > 12) throw new BadRequestException(`${label} can have at most 12 items`);
      const cleaned = values.map((value) => value.trim()).filter(Boolean);
      if (cleaned.some((value) => value.length > 60)) {
        throw new BadRequestException(`${label} items must be at most 60 characters`);
      }
      if (new Set(cleaned.map((value) => value.toLocaleLowerCase())).size !== cleaned.length) {
        throw new BadRequestException(`${label} items must be unique`);
      }
      return cleaned;
    };
    const interests = list(input.interests, 'Interests');
    const hobbies = list(input.hobbies, 'Hobbies');
    if (!interests.length && !hobbies.length) {
      throw new BadRequestException('Add at least one interest or hobby');
    }
    const user = await this.users.findByIdAndUpdate(userId, {
      $set: {
        name,
        profession: optional(input.profession, 'Profession'),
        job: optional(input.job, 'Job'),
        fieldOfStudy: optional(input.fieldOfStudy, 'Field of study'),
        interests,
        hobbies,
        profileCompleted: true,
      },
    }, { returnDocument: 'after', runValidators: true }).exec();
    if (!user) throw new UnauthorizedException('Invalid session');
    return user;
  }

  async profilePhoto(userId: string): Promise<string | null> {
    const user = await this.users.findById(userId).select('+profilePhoto').exec();
    return user?.profilePhoto || null;
  }

  async updateProfilePhoto(userId: string, photo: string | null): Promise<User> {
    // Removing a photo stays possible; a new one is not stored on Vercel's free plan.
    if (photo?.trim()) assertNotFrozen('mediaFiles');
    const update = photo?.trim()
      ? { $set: { profilePhoto: validateProfilePhoto(photo), hasProfilePhoto: true } }
      : { $unset: { profilePhoto: 1 }, $set: { hasProfilePhoto: false } };
    const user = await this.users.findByIdAndUpdate(userId, update, { returnDocument: 'after' }).exec();
    if (!user) throw new UnauthorizedException('Invalid session');
    return user;
  }

  /** T50: remembers that the welcome guide was seen. `false` lets the person see it again. */
  async setOnboardingCompleted(userId: string, completed: boolean): Promise<User> {
    const user = await this.users.findByIdAndUpdate(userId, { $set: { onboardingCompleted: completed } }, { returnDocument: 'after' }).exec();
    if (!user) throw new UnauthorizedException('Invalid session');
    return user;
  }

  private validateCredentials(email: string, password: string): void {
    if (email.length > 254 || !emailPattern.test(email)) {
      throw new BadRequestException('Enter a valid email address');
    }
    if (password.length < 8 || password.length > 128) {
      throw new BadRequestException('Password must be between 8 and 128 characters');
    }
  }

  private sign(userId: string): string {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
      sub: userId,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + tokenLifetimeSeconds,
    })).toString('base64url');
    const body = `${header}.${payload}`;
    const signature = createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${body}.${signature}`;
  }
}
