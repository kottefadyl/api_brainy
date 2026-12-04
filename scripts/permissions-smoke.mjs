// T59: detailed permissions of a person a collection is shared with.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';

const endpoint = `http://localhost:${process.env.PORT ?? 3000}/graphql`;
assert.ok(process.env.MONGODB_URI, 'Set MONGODB_URI for cleanup');
await mongoose.connect(process.env.MONGODB_URI);

const call = async (query, variables = {}, token) => (await fetch(endpoint, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify({ query, variables }),
})).json();
const data = (result) => { assert.equal(result.errors, undefined, JSON.stringify(result.errors)); return result.data; };
const denied = (result, pattern) => { assert.ok(result.errors?.length, JSON.stringify(result)); assert.match(result.errors[0].message, pattern); };

const users = [];
const register = async (name) => {
  const auth = data(await call('mutation($i:RegisterInput!){register(input:$i){token user{id}}}', { i: { name, email: `perm-${randomUUID()}@example.test`, password: 'test-password-123' } })).register;
  users.push(auth.user.id);
  return auth;
};
const grant = 'mutation($c:String!,$u:String,$r:CollectionRole!,$p:[CollectionPermission!],$f:[String!]){addCollectionMember(collectionId:$c,memberUserId:$u,role:$r,permissions:$p,sharedFieldIds:$f){id members{userId role permissions}}}';
const formats = 'formats{id version name color fields{id name kind} createdBy{name} updatedBy{name}}';
const createEntry = 'mutation($c:String!,$i:SaveEntryInput!){createEntry(collectionId:$c,input:$i){id}}';
const updateEntry = 'mutation($id:String!,$i:SaveEntryInput!){updateEntry(id:$id,input:$i){id}}';
const deleteEntry = 'mutation($id:String!){deleteEntry(id:$id)}';
const addFormat = `mutation($c:String!,$i:CollectionFormatInput!){addCollectionFormat(collectionId:$c,input:$i){${formats}}}`;
const updateFormat = `mutation($c:String!,$f:String!,$i:UpdateCollectionFormatInput!){updateCollectionFormat(collectionId:$c,formatId:$f,input:$i){${formats}}}`;
const removeFormat = 'mutation($c:String!,$f:String!){removeCollectionFormat(collectionId:$c,formatId:$f){formats{id}}}';
const impact = 'query($c:String!,$f:String!){collectionFormatImpact(collectionId:$c,formatId:$f){entryCount}}';
const mine = 'query{collectionsList{id members{userId role permissions}}}';

try {
  const awa = await register('Awa');
  const bruno = await register('Bruno');
  const invite = data(await call('query{collaborationInviteToken}', {}, awa.token)).collaborationInviteToken;
  data(await call('mutation($t:String!){acceptCollaboration(token:$t){userId}}', { t: invite }, bruno.token));

  const shop = data(await call(`mutation($i:CreateCollectionInput!){createCollection(input:$i){id ${formats}}}`, { i: { name: 'Atelier', formats: [{ name: 'Notes', color: '#EEF5FF', fields: [{ name: 'Title', kind: 'TITLE' }] }] } }, awa.token)).createCollection;
  const notes = shop.formats[0];
  const note = (value) => ({ formatId: notes.id, values: [{ fieldId: notes.fields[0].id, value }] });
  const owned = data(await call(createEntry, { c: shop.id, i: note('Owner note') }, awa.token)).createEntry.id;
  const set = async (permissions, role = 'EDITOR', f) => data(await call(grant, { c: shop.id, u: bruno.user.id, r: role, p: permissions, f }, awa.token)).addCollectionMember.members[0];

  // Add only: a new entry is accepted, changing or deleting one is refused.
  assert.deepEqual(await set(['ADD_ENTRIES']), { userId: bruno.user.id, role: 'EDITOR', permissions: ['ADD_ENTRIES'] });
  assert.deepEqual(data(await call(mine, {}, bruno.token)).collectionsList.find((item) => item.id === shop.id).members, [{ userId: bruno.user.id, role: 'EDITOR', permissions: ['ADD_ENTRIES'] }], 'the member sees their own permissions');
  const added = data(await call(createEntry, { c: shop.id, i: note('Bruno note') }, bruno.token)).createEntry.id;
  denied(await call(updateEntry, { id: owned, i: note('Changed') }, bruno.token), /not allowed to modify entries/);
  denied(await call(deleteEntry, { id: owned }, bruno.token), /not allowed to delete entries/);
  denied(await call(addFormat, { c: shop.id, i: { name: 'Tools', color: '#EDF9F3', fields: [{ name: 'Name', kind: 'TITLE' }] } }, bruno.token), /not allowed to add data formats/);

  // Modify and delete, without adding.
  await set(['EDIT_ENTRIES', 'DELETE_ENTRIES']);
  denied(await call(createEntry, { c: shop.id, i: note('Again') }, bruno.token), /not allowed to add entries/);
  data(await call(updateEntry, { id: owned, i: note('Changed by Bruno') }, bruno.token));
  assert.equal(data(await call(deleteEntry, { id: added }, bruno.token)).deleteEntry, true);

  // Resending only the role (other screens do) keeps the chosen permissions; none means read only.
  data(await call(grant, { c: shop.id, u: bruno.user.id, r: 'EDITOR' }, awa.token));
  assert.deepEqual((await set(undefined)).permissions, ['EDIT_ENTRIES', 'DELETE_ENTRIES']);
  assert.deepEqual(await set([]), { userId: bruno.user.id, role: 'READER', permissions: [] });
  denied(await call(updateEntry, { id: owned, i: note('Nope') }, bruno.token), /Read-only/);
  assert.deepEqual((await set(undefined, 'EDITOR')).permissions, ['ADD_ENTRIES', 'EDIT_ENTRIES', 'DELETE_ENTRIES'], 'read and write as before T59');
  denied(await call(grant, { c: shop.id, u: bruno.user.id, r: 'EDITOR', p: ['ADD_ENTRIES', 'ADD_ENTRIES'] }, awa.token), /valid permissions/);

  // Data formats: add, modify (the entry count is the owner's), delete only an unused one.
  await set(['ADD_FORMATS', 'EDIT_FORMATS', 'DELETE_FORMATS']);
  const tools = data(await call(addFormat, { c: shop.id, i: { name: 'Tools', color: '#EDF9F3', fields: [{ name: 'Name', kind: 'TITLE' }] } }, bruno.token)).addCollectionFormat.formats.find((item) => item.name === 'Tools');
  assert.deepEqual([tools.createdBy.name, tools.updatedBy.name], ['Bruno', 'Bruno']);
  assert.equal(data(await call(impact, { c: shop.id, f: notes.id }, bruno.token)).collectionFormatImpact.entryCount, 1, 'impact counts the owner entries');
  const renamed = data(await call(updateFormat, { c: shop.id, f: notes.id, i: { name: 'Notes 2', expectedVersion: notes.version ?? 1, fields: [{ id: notes.fields[0].id, name: 'Title', kind: 'TITLE' }] } }, bruno.token)).updateCollectionFormat.formats.find((item) => item.id === notes.id);
  assert.equal(renamed.updatedBy.name, 'Bruno');
  assert.equal(renamed.createdBy, null, 'older data formats have no recorded creator (shown as the owner)');
  denied(await call(updateFormat, { c: shop.id, f: notes.id, i: { name: 'Notes 2', expectedVersion: (notes.version ?? 1) + 1, fields: [{ id: notes.fields[0].id, name: 'Title', kind: 'NUMBER' }] } }, bruno.token), /saved values/);
  denied(await call(removeFormat, { c: shop.id, f: notes.id }, bruno.token), /still has entries/);
  assert.deepEqual(data(await call(removeFormat, { c: shop.id, f: tools.id }, bruno.token)).removeCollectionFormat.formats.map((item) => item.id), [notes.id]);
  denied(await call(removeFormat, { c: shop.id, f: notes.id }, awa.token), /at least one data format/);

  // A member who does not see every field cannot change the data format.
  await set(['EDIT_FORMATS'], 'EDITOR', [notes.fields[0].id]);
  const second = data(await call(addFormat, { c: shop.id, i: { name: 'Pairs', color: '#FFF5EB', fields: [{ name: 'Left', kind: 'TITLE' }, { name: 'Right', kind: 'TEXT' }] } }, awa.token)).addCollectionFormat.formats.find((item) => item.name === 'Pairs');
  await set(['EDIT_FORMATS'], 'EDITOR', [second.fields[0].id]);
  denied(await call(updateFormat, { c: shop.id, f: second.id, i: { name: 'Pairs', expectedVersion: second.version ?? 1, fields: [{ id: second.fields[0].id, name: 'Left', kind: 'TITLE' }] } }, bruno.token), /all shared with you/);
  await set(['ADD_ENTRIES']);
  denied(await call(removeFormat, { c: shop.id, f: second.id }, bruno.token), /not allowed to delete data formats/);

  console.log('Permissions smoke passed: add only, modify and delete only, role kept, read only, data formats added, changed and deleted, field restriction.');
} finally {
  const db = mongoose.connection.db;
  const collections = await db.collection('collections').find({ ownerId: { $in: users } }).project({ _id: 1 }).toArray();
  const ids = collections.map((item) => String(item._id));
  await db.collection('entries').deleteMany({ collectionId: { $in: ids } });
  await db.collection('auditlogs').deleteMany({ collectionId: { $in: ids } });
  await db.collection('collections').deleteMany({ ownerId: { $in: users } });
  await db.collection('collaborations').deleteMany({ userIds: { $in: users } });
  await db.collection('collaboratorinvites').deleteMany({ userId: { $in: users } });
  await db.collection('users').deleteMany({ _id: { $in: users.map((id) => new mongoose.Types.ObjectId(id)) } });
  await mongoose.disconnect();
}
