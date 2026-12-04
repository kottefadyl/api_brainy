// T59: delete a data format. Only an unused one goes: no entry, nothing in the collection
// or elsewhere that points to it, and never the last data format of a collection.
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Args, Context, Mutation, Resolver } from '@nestjs/graphql';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuthService } from '../auth/auth.service.js';
import { CollectionPermission } from './collaboration.schema.js';
import { CollaborationService } from './collaboration.service.js';
import { Collection } from './collection.schema.js';
import { CollectionsService } from './collections.service.js';
import { ContributionLink, ContributionSubmission } from './contribution.schema.js';
import { DataSource } from './data-source.schema.js';
import { Entry } from './entry.schema.js';
import { LedgerHead } from './ledger.schema.js';

type Request = { headers: { authorization?: string } };

@Resolver()
export class FormatRemovalResolver {
  constructor(
    private readonly collections: CollectionsService,
    private readonly collaboration: CollaborationService,
    private readonly auth: AuthService,
    @InjectModel(Collection.name) private readonly collectionModel: Model<Collection>,
    @InjectModel(Entry.name) private readonly entries: Model<Entry>,
    @InjectModel(ContributionLink.name) private readonly contributionLinks: Model<ContributionLink>,
    @InjectModel(ContributionSubmission.name) private readonly submissions: Model<ContributionSubmission>,
    @InjectModel(DataSource.name) private readonly dataSources: Model<DataSource>,
    @InjectModel(LedgerHead.name) private readonly ledgerHeads: Model<LedgerHead>,
  ) {}

  @Mutation(() => Collection)
  async removeCollectionFormat(@Args('collectionId') collectionId: string, @Args('formatId') formatId: string, @Context('req') request: Request): Promise<Collection> {
    const userId = (await this.auth.currentUser(request.headers.authorization)).id;
    const collection = await this.collections.one(collectionId, userId);
    this.collaboration.checkPermission(collection, userId, CollectionPermission.DELETE_FORMATS);
    const format = collection.formats.find((item) => item.id === formatId);
    if (!format) throw new NotFoundException('Data format not found in this collection');
    if (collection.formats.length <= 1) throw new BadRequestException('A collection keeps at least one data format');
    if (await this.entries.exists({ collectionId: collection.id, formatId })) throw new BadRequestException(`The data format ${format.name} still has entries. Delete them first`);
    const elsewhere = await Promise.all([
      this.contributionLinks.exists({ collectionId: collection.id, formatId }),
      this.submissions.exists({ collectionId: collection.id, formatId }),
      this.dataSources.exists({ collectionId: collection.id, formatId }),
      this.ledgerHeads.exists({ collectionId: collection.id, formatId }),
      this.collectionModel.exists({ _id: { $ne: collection.id }, $or: [{ 'formats.linkedSource.sourceFormatId': formatId }, { 'sharedObjects.sourceFormatId': formatId }] }),
    ]);
    if (elsewhere.some(Boolean)) throw new BadRequestException(`The data format ${format.name} is used by a contribution link, a data source, a register or another collection. Remove that use first`);
    // Saved views only list it among others; any other mention (fields, formulas, stock rules, totals…) blocks the deletion.
    const plain = (collection as unknown as { toObject: () => unknown }).toObject() as Record<string, unknown> & { formats: { id: string }[]; views?: { formatIds: string[] }[] };
    const rest = { ...plain, _id: undefined, formats: plain.formats.filter((item) => item.id !== formatId).map((item) => ({ ...item, copiedFromFormatId: undefined })), views: (plain.views ?? []).map((view) => ({ ...view, formatIds: view.formatIds.filter((id) => id !== formatId) })) };
    if (JSON.stringify(rest).includes(formatId)) throw new BadRequestException(`The data format ${format.name} is used elsewhere in this collection (a field, a formula, a rule or a view setting). Remove that use first`);
    const updated = await this.collectionModel.findOneAndUpdate(
      { _id: collection.id, 'formats.id': formatId, 'formats.1': { $exists: true } },
      { $pull: { formats: { id: formatId }, 'views.$[].formatIds': formatId } },
      { returnDocument: 'after' },
    ).exec();
    if (!updated) throw new BadRequestException('Data format changed. Refresh and try again');
    await this.collaboration.logAction(collection.id, userId, 'UPDATE_FORMAT', `Deleted data format ${format.name}`);
    return updated;
  }
}
