// T58: creates a collection from an everyday-life template (domestic-templates.ts). Formats without object references
// are created first, then the formats that point to an object model, then views, stock rules, task planner and totals.
import type { Model } from 'mongoose';
import { Collection, FieldKind } from './collection.schema.js';
import type { CollectionsService } from './collections.service.js';
import type { StockService } from './stock.service.js';
import type { TaskPlannerService } from './task-planner.service.js';
import type { DomesticFormat, DomesticTemplate } from './domestic-templates.js';

export type DomesticSetupDeps = { collections: CollectionsService; stock: StockService; planner: TaskPlannerService; collectionModel: Model<Collection> };
type Saved = Collection['formats'][number];

export async function createDomesticCollection(deps: DomesticSetupDeps, template: DomesticTemplate, name: string, ownerId: string, options: { language?: string; timeZone?: string; calculations: boolean }): Promise<Collection> {
  const { collections, stock, planner, collectionModel } = deps;
  const hasRef = (format: DomesticFormat) => format.fields.some((field) => field.ref !== undefined);
  const plain = template.formats.map((format, index) => ({ format, index })).filter(({ format }) => !hasRef(format));
  const linked = template.formats.map((format, index) => ({ format, index })).filter(({ format }) => hasRef(format));
  const ids: string[] = [];
  const input = (format: DomesticFormat) => ({
    name: format.name, color: format.color, objectModel: format.objectModel, sensitivity: format.sensitivity,
    fields: format.fields.map(({ ref, role: _role, ...field }) => ref === undefined ? field : { ...field, targetObjectFormatId: ids[ref], multiple: false }),
  });

  let collection = await collections.create({ name, formats: plain.map(({ format }) => input(format)) } as never, ownerId);
  plain.forEach(({ index }, position) => { ids[index] = collection.formats[position].id; });
  for (const { format, index } of linked) {
    collection = await collections.addFormat(collection.id, input(format) as never, ownerId);
    ids[index] = collection.formats.at(-1)!.id;
  }
  collection = (await collectionModel.findOneAndUpdate({ _id: collection.id, ownerId }, { $set: { templateId: template.id, calculations: options.calculations } }, { returnDocument: 'after' }).exec())!;

  const saved = (index: number): Saved => collection.formats.find((format) => format.id === ids[index])!;
  const fieldOf = (format: Saved, kind: FieldKind, nth = 0) => format.fields.filter((field) => field.kind === kind)[nth]?.id;
  const fieldByName = (format: Saved, fieldName?: string) => fieldName ? format.fields.find((field) => field.name === fieldName)?.id : undefined;

  for (const view of template.views ?? []) {
    const format = saved(view.format);
    const base = { name: view.name, layout: view.layout, formatIds: [format.id], sort: 'NEWEST', groupByFormat: false };
    if (view.layout === 'TABLE') collection = await collections.saveView(collection.id, ownerId, { ...base, columnFieldIds: format.fields.filter((field) => field.kind !== FieldKind.LONG_TEXT).map((field) => field.id) } as never);
    if (view.layout === 'TASKS') collection = await collections.saveView(collection.id, ownerId, { ...base, columnFieldIds: format.fields.map((field) => field.id), taskDoneFieldId: fieldOf(format, FieldKind.BOOLEAN), taskDueFieldId: fieldOf(format, FieldKind.DATE, 1) ?? fieldOf(format, FieldKind.DATE) } as never);
    if (view.layout === 'CALENDAR') collection = await collections.saveView(collection.id, ownerId, { ...base, columnFieldIds: format.fields.map((field) => field.id), calendarStartFieldId: fieldOf(format, FieldKind.DATETIME), calendarEndFieldId: fieldOf(format, FieldKind.DATETIME, 1), calendarTimeZone: options.timeZone || 'UTC' } as never);
  }

  for (const rule of template.stock ?? []) {
    const definition = template.formats[rule.format];
    const format = saved(rule.format);
    const role = (wanted: string) => fieldByName(format, definition.fields.find((field) => field.role === wanted)?.name);
    collection = await stock.saveRule(collection.id, ownerId, { name: format.name, formatId: format.id, kind: rule.kind, productFieldId: fieldOf(format, FieldKind.OBJECT_REF)!, quantityFieldId: fieldOf(format, FieldKind.NUMBER)!, dateFieldId: fieldOf(format, FieldKind.DATETIME), toLocationFieldId: role('to'), fromLocationFieldId: role('from'), reasonFieldId: role('reason'), lotFieldId: role('lot') });
  }

  if (template.periodTotals !== undefined) {
    const format = saved(template.periodTotals);
    const periodTotals = { formatId: format.id, dateFieldId: fieldOf(format, FieldKind.DATE), amountFieldId: fieldOf(format, FieldKind.NUMBER) };
    collection = (await collectionModel.findOneAndUpdate({ _id: collection.id, ownerId }, { $set: { periodTotals } }, { returnDocument: 'after' }).exec())!;
  }

  if (template.planner !== undefined) collection = await planner.setUp(collection.id, ids[template.planner], ownerId, options.language);
  return collection;
}
