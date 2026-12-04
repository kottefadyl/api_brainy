import { Field, ID, ObjectType, registerEnumType } from '@nestjs/graphql';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export enum CollectionRole {
  OWNER = 'OWNER',
  EDITOR = 'EDITOR',
  READER = 'READER',
}

registerEnumType(CollectionRole, { name: 'CollectionRole' });

/** T59: what a member may change in a shared collection, beyond reading it. */
export enum CollectionPermission {
  ADD_ENTRIES = 'ADD_ENTRIES',
  EDIT_ENTRIES = 'EDIT_ENTRIES',
  DELETE_ENTRIES = 'DELETE_ENTRIES',
  ADD_FORMATS = 'ADD_FORMATS',
  EDIT_FORMATS = 'EDIT_FORMATS',
  DELETE_FORMATS = 'DELETE_FORMATS',
}

registerEnumType(CollectionPermission, { name: 'CollectionPermission' });

export const ENTRY_PERMISSIONS = [CollectionPermission.ADD_ENTRIES, CollectionPermission.EDIT_ENTRIES, CollectionPermission.DELETE_ENTRIES];
export const ALL_PERMISSIONS = Object.values(CollectionPermission);

@ObjectType()
@Schema({ _id: false })
export class CollectionMember {
  @Field()
  @Prop({ required: true })
  userId!: string;

  @Field()
  @Prop({ required: true })
  email!: string;

  @Field()
  @Prop({ required: true })
  name!: string;

  @Field(() => CollectionRole)
  @Prop({ required: true, enum: Object.values(CollectionRole), default: CollectionRole.READER })
  role!: CollectionRole;

  @Field()
  @Prop({ required: true, default: () => new Date() })
  addedAt!: Date;

  @Field(() => [String], { nullable: true })
  @Prop({ type: [String], default: [] })
  sharedFieldIds?: string[];

  @Field(() => [String], { nullable: true })
  @Prop({ type: [String], default: [] })
  sensitiveFieldIds?: string[];

  /** Read-and-write members saved before T59 have none stored: they keep the three entry permissions. */
  @Field(() => [CollectionPermission], { nullable: true })
  @Prop({ type: [String], enum: Object.values(CollectionPermission), default: undefined })
  permissions?: CollectionPermission[];
}

/** What a member may do: the stored choice, or what their role gave before T59. */
export function memberPermissions(member: Pick<CollectionMember, 'role' | 'permissions'>): CollectionPermission[] {
  if (member.role === CollectionRole.OWNER) return [...ALL_PERMISSIONS];
  if (member.role === CollectionRole.READER) return [];
  return member.permissions?.length ? [...member.permissions] : [...ENTRY_PERMISSIONS];
}

export const CollectionMemberSchema = SchemaFactory.createForClass(CollectionMember);

@ObjectType()
@Schema({ timestamps: true })
export class AuditLog {
  @Field(() => ID)
  id!: string;

  @Field()
  @Prop({ required: true, index: true })
  collectionId!: string;

  @Field()
  @Prop({ required: true, index: true })
  userId!: string;

  @Field()
  @Prop({ required: true })
  action!: string;

  @Field({ nullable: true })
  @Prop()
  details?: string;

  @Field()
  @Prop({ required: true, default: () => new Date() })
  occurredAt!: Date;

  /** Fingerprint of a sensitive aggregate query (T43/3); never a value. */
  @Prop()
  queryKey?: string;

  /** Number of observations behind a sensitive aggregate (T43/3). */
  @Prop()
  observationCount?: number;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ collectionId: 1, occurredAt: -1 });
AuditLogSchema.index({ collectionId: 1, userId: 1, action: 1, occurredAt: -1 });
