// T58 smoke: every everyday-life template is listed by theme in EN and FR and creates a working collection
// (object references, views, stock rules, task planner, period totals), and a habit repeats day by day.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const url = process.env.API_URL || `http://localhost:${process.env.PORT || 3000}/graphql`;
async function gql(query, variables, token) {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ query, variables }) });
  const body = await response.json();
  if (body.errors?.length) throw new Error(body.errors[0].message);
  return body.data;
}

const DOMESTIC = ['pantry', 'recipes', 'home', 'papers', 'family_health', 'kids', 'birthdays', 'pets', 'lending', 'budget', 'debts', 'valuables', 'journal', 'habits', 'watchlist', 'travel', 'garden', 'car'];
const expect = {
  pantry: { formats: 4, views: ['TASKS'], stock: ['IN', 'OUT'], calculations: true },
  recipes: { formats: 2, views: ['CALENDAR'] },
  home: { formats: 3, views: ['TASK_DAY', 'TASK_CALENDAR'], planner: true },
  papers: { formats: 2, views: ['TABLE'] },
  family_health: { formats: 5, views: ['CALENDAR', 'TABLE'] },
  kids: { formats: 4, views: ['CALENDAR', 'TABLE'] },
  birthdays: { formats: 2, views: ['TABLE'] },
  pets: { formats: 3, views: [] },
  lending: { formats: 1, views: ['TASKS'] },
  budget: { formats: 3, views: [], totals: true, calculations: true },
  debts: { formats: 4, views: [], calculations: true },
  valuables: { formats: 1, views: ['TABLE'], calculations: true },
  journal: { formats: 1, views: [] },
  habits: { formats: 1, views: ['TASK_DAY', 'TASK_CALENDAR'], planner: true },
  watchlist: { formats: 1, views: ['TABLE'] },
  travel: { formats: 4, views: ['CALENDAR', 'TASKS'] },
  garden: { formats: 3, views: ['TASK_DAY', 'TASK_CALENDAR'], planner: true },
  car: { formats: 3, views: [], totals: true, calculations: true },
};
const COLLECTION = 'id templateId calculations formats { id name objectModel fields { id name kind targetObjectFormatId } } savedViews { layout } stockRules { kind } taskPlanner { formatId repeatFieldId startFieldId } periodTotals { formatId }';

try {
  const token = (await gql('mutation($input:RegisterInput!) { register(input:$input) { token } }', { input: { name: 'Home Tester', email: `domestic-${randomUUID()}@example.test`, password: 'temporary-test-password' } })).register.token;

  for (const language of ['en', 'fr']) {
    const listed = (await gql('query($l:String){starterTemplates(language:$l){id name group groupName calculations}}', { l: language })).starterTemplates;
    assert.equal(listed[0].id, 'blank', 'Start from scratch stays first');
    for (const id of DOMESTIC) assert.ok(listed.some((item) => item.id === id), `${id} listed in ${language}`);
    const groups = listed.map((item) => item.group);
    assert.deepEqual(groups, [...groups].sort((a, b) => ['start', 'home', 'family', 'money', 'life', 'learn', 'work'].indexOf(a) - ['start', 'home', 'family', 'money', 'life', 'learn', 'work'].indexOf(b)), 'templates come grouped by theme');
    assert.equal(listed.find((item) => item.id === 'pantry').groupName, language === 'fr' ? 'Maison' : 'Home');

    for (const id of DOMESTIC) {
      const want = expect[id];
      const c = (await gql(`mutation($t:String!,$n:String!,$l:String){createCollectionFromTemplate(templateId:$t,name:$n,language:$l,timeZone:"Africa/Douala"){${COLLECTION}}}`, { t: id, n: `${id} ${language}`, l: language }, token)).createCollectionFromTemplate;
      assert.equal(c.templateId, id, `${id}: provenance kept`);
      assert.equal(c.formats.length, want.formats, `${id}: formats`);
      assert.equal(c.calculations, !!want.calculations, `${id}: calculations default`);
      assert.deepEqual(c.savedViews.map((view) => view.layout).filter((layout) => layout !== 'LIST').sort(), [...want.views].sort(), `${id}: views`);
      assert.deepEqual(c.stockRules.map((rule) => rule.kind).sort(), want.stock ?? [], `${id}: stock rules`);
      assert.equal(!!c.taskPlanner, !!want.planner, `${id}: task planner`);
      assert.equal(!!c.periodTotals, !!want.totals, `${id}: period totals`);
      const models = new Set(c.formats.filter((format) => format.objectModel).map((format) => format.id));
      for (const field of c.formats.flatMap((format) => format.fields).filter((field) => field.kind === 'OBJECT_REF')) assert.ok(models.has(field.targetObjectFormatId), `${id}: ${field.name} points to an object model`);

      if (id === 'habits' && language === 'fr') {
        const p = c.taskPlanner;
        const format = c.formats.find((item) => item.id === p.formatId);
        const entry = (await gql('mutation($id:String!,$input:SaveEntryInput!){createEntry(collectionId:$id,input:$input){id}}', { id: c.id, input: { formatId: p.formatId, values: [{ fieldId: format.fields[0].id, value: 'Boire 2 L d’eau' }, { fieldId: p.repeatFieldId, value: 'Chaque jour' }, { fieldId: p.startFieldId, value: '2026-11-01' }] } }, token)).createEntry.id;
        const agenda = (await gql('query($id:String!){taskAgenda(collectionId:$id,from:"2026-11-10",to:"2026-11-12",today:"2026-11-12",timeZone:"Africa/Douala"){occurrences{entryId date repeating}}}', { id: c.id }, token)).taskAgenda;
        assert.equal(agenda.occurrences.filter((item) => item.entryId === entry && item.repeating).length, 3, 'a daily habit appears every day');
      }
    }
  }
  console.log(`Domestic templates smoke passed: ${DOMESTIC.length} templates in EN and FR`);
} catch (error) {
  console.error(error);
  process.exit(1);
}
