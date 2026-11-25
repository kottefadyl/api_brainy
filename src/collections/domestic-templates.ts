// T58: everyday-life starter templates (home, family, money, leisure). Pure data: the formats of each template,
// plus what to set up after creation (object references, views, stock rules, task planner, period totals).
// The generic set-up lives in domestic-template.setup.ts so starter-template.resolver.ts stays small.
import { FieldKind, SensitivityLevel } from './collection.schema.js';
import { taskTemplateFields } from './task-planner.service.js';

export type TemplateGroup = 'start' | 'home' | 'family' | 'money' | 'life' | 'learn' | 'work';
export const TEMPLATE_GROUPS: TemplateGroup[] = ['start', 'home', 'family', 'money', 'life', 'learn', 'work'];
export const templateGroupName = (group: TemplateGroup, fr: boolean): string => ({
  start: fr ? 'Pour commencer' : 'Getting started',
  home: fr ? 'Maison' : 'Home',
  family: fr ? 'Famille et proches' : 'Family and friends',
  money: fr ? 'Argent du foyer' : 'Household money',
  life: fr ? 'Loisirs et bien-être' : 'Leisure and well-being',
  learn: fr ? 'Apprendre et écrire' : 'Learn and write',
  work: fr ? 'Travail et mesures' : 'Work and measurements',
})[group];

/** `ref`: index (in `formats`) of the object model this reference points to. `role`: its part in a stock rule. */
export type DomesticField = { name: string; kind: FieldKind; options?: string[]; unit?: string; ref?: number; showInList?: boolean; sensitivity?: SensitivityLevel; role?: 'to' | 'from' | 'reason' | 'lot' };
export type DomesticFormat = { name: string; color: string; fields: DomesticField[]; objectModel?: boolean; sensitivity?: SensitivityLevel };
export type DomesticView = { name: string; layout: 'CALENDAR' | 'TABLE' | 'TASKS'; format: number };
export type DomesticTemplate = {
  id: string; group: TemplateGroup; name: string; description: string; formats: DomesticFormat[];
  views?: DomesticView[];
  /** Index of the format that gets the task planner (repeat, Day and Calendar task views). */
  planner?: number;
  stock?: { format: number; kind: 'IN' | 'OUT' }[];
  /** Week, month and year totals on the first date and first number of this format. */
  periodTotals?: number;
};


const K = FieldKind;
const PERSONAL = SensitivityLevel.PERSONAL;
const SENSITIVE = SensitivityLevel.SENSITIVE;

export function domesticTemplates(fr: boolean): DomesticTemplate[] {
  const t = (en: string, french: string) => fr ? french : en;
  const title = (en = 'Title', french = 'Titre'): DomesticField => ({ name: t(en, french), kind: K.TITLE });
  const name = () => title('Name', 'Nom');
  const date = (en = 'Date', french = 'Date', showInList = false): DomesticField => ({ name: t(en, french), kind: K.DATE, ...(showInList ? { showInList } : {}) });
  const money = (en = 'Amount', french = 'Montant'): DomesticField => ({ name: t(en, french), kind: K.NUMBER });
  const text = (en: string, french: string): DomesticField => ({ name: t(en, french), kind: K.TEXT });
  const long = (en: string, french: string): DomesticField => ({ name: t(en, french), kind: K.LONG_TEXT });
  const file = (en: string, french: string): DomesticField => ({ name: t(en, french), kind: K.ATTACHMENT });
  const check = (en: string, french: string): DomesticField => ({ name: t(en, french), kind: K.BOOLEAN, showInList: true });
  const pick = (en: string, french: string, options: [string, string][], multi = false): DomesticField => ({ name: t(en, french), kind: multi ? K.MULTI_SELECT : K.SELECT, options: options.map(([a, b]) => t(a, b)) });
  const ref = (en: string, french: string, index: number): DomesticField => ({ name: t(en, french), kind: K.OBJECT_REF, ref: index });
  const num = (en: string, french: string, unit?: string): DomesticField => ({ name: t(en, french), kind: K.NUMBER, ...(unit ? { unit } : {}) });
  const start = (): DomesticField => ({ name: t('Start', 'Début'), kind: K.DATETIME });
  const end = (): DomesticField => ({ name: t('End', 'Fin'), kind: K.DATETIME });
  const tasks = taskTemplateFields(fr) as DomesticField[];

  return [
    // ── Home ──────────────────────────────────────────────────────────────
    { id: 'pantry', group: 'home', name: t('Groceries and pantry', 'Courses et garde-manger'), description: t('A shared shopping list to tick off, and what is left in the cupboard, fridge and freezer.', 'Une liste de courses à cocher à plusieurs, et ce qui reste dans le placard, le frigo et le congélateur.'), formats: [
      { name: t('Item', 'Article'), color: '#EDF9F3', objectModel: true, fields: [name(), pick('Aisle', 'Rayon', [['Fruit and vegetables', 'Fruits et légumes'], ['Fresh', 'Frais'], ['Grocery', 'Épicerie'], ['Drinks', 'Boissons'], ['Frozen', 'Surgelés'], ['Hygiene', 'Hygiène'], ['Cleaning', 'Entretien'], ['Other', 'Autre']]), num('Keep at least', 'Garder au moins', 'item')] },
      { name: t('To buy', 'À acheter'), color: '#FFF5EB', fields: [title('Item', 'Article'), check('Bought', 'Acheté'), num('Quantity', 'Quantité'), pick('Aisle', 'Rayon', [['Fruit and vegetables', 'Fruits et légumes'], ['Fresh', 'Frais'], ['Grocery', 'Épicerie'], ['Drinks', 'Boissons'], ['Frozen', 'Surgelés'], ['Hygiene', 'Hygiène'], ['Cleaning', 'Entretien'], ['Other', 'Autre']]), text('Note', 'Note')] },
      { name: t('Put away', 'Rangé'), color: '#EAF8FA', fields: [title(), ref('Item', 'Article', 0), num('Quantity', 'Quantité', 'item'), { name: t('Date', 'Date'), kind: K.DATETIME }, { ...text('Stored in (cupboard, fridge…)', 'Rangé dans (placard, frigo…)'), role: 'to' }, date('Best before', 'À consommer avant', true)] },
      { name: t('Used up', 'Consommé'), color: '#FFF0F4', fields: [title(), ref('Item', 'Article', 0), num('Quantity', 'Quantité', 'item'), { name: t('Date', 'Date'), kind: K.DATETIME }, { ...text('Taken from', 'Pris dans'), role: 'from' }, { ...text('Reason', 'Motif'), role: 'reason' }] },
    ], views: [{ name: t('Shopping list', 'Liste de courses'), layout: 'TASKS', format: 1 }], stock: [{ format: 2, kind: 'IN' }, { format: 3, kind: 'OUT' }] },

    { id: 'recipes', group: 'home', name: t('Recipes and meals', 'Recettes et repas'), description: t('Your recipes with ingredients, steps and videos, and a calendar of the week’s meals.', 'Vos recettes avec ingrédients, étapes et vidéos, et un calendrier des repas de la semaine.'), formats: [
      { name: t('Recipe', 'Recette'), color: '#FFF0F4', objectModel: true, fields: [name(), pick('Course', 'Catégorie', [['Breakfast', 'Petit-déjeuner'], ['Starter', 'Entrée'], ['Main', 'Plat'], ['Side', 'Accompagnement'], ['Dessert', 'Dessert'], ['Sauce', 'Sauce'], ['Drink', 'Boisson']]), num('Servings', 'Portions'), { name: t('Preparation', 'Préparation'), kind: K.DURATION, unit: 'min' }, { name: t('Cooking', 'Cuisson'), kind: K.DURATION, unit: 'min' }, long('Ingredients', 'Ingrédients'), long('Steps', 'Étapes'), { name: t('Photo or video (link)', 'Photo ou vidéo (lien)'), kind: K.LINK }, check('Favourite', 'Favorite')] },
      { name: t('Planned meal', 'Repas prévu'), color: '#FFF5EB', fields: [title(), ref('Recipe', 'Recette', 0), start(), end(), pick('Meal', 'Repas', [['Breakfast', 'Petit-déjeuner'], ['Lunch', 'Déjeuner'], ['Snack', 'Goûter'], ['Dinner', 'Dîner']]), text('Note', 'Note')] },
    ], views: [{ name: t('Meals of the week', 'Menu de la semaine'), layout: 'CALENDAR', format: 1 }] },

    { id: 'home', group: 'home', name: t('House and upkeep', 'Maison et entretien'), description: t('Appliances with warranty and invoice, upkeep that comes back on its own, and repairs.', 'Appareils avec garantie et facture, entretiens qui reviennent tout seuls, et réparations.'), formats: [
      { name: t('Upkeep', 'Entretien'), color: '#FFF5EB', fields: tasks },
      { name: t('Appliance', 'Équipement'), color: '#EEF5FF', objectModel: true, fields: [name(), pick('Room', 'Pièce', [['Kitchen', 'Cuisine'], ['Living room', 'Salon'], ['Bedroom', 'Chambre'], ['Bathroom', 'Salle de bain'], ['Garage', 'Garage'], ['Outside', 'Extérieur'], ['Other', 'Autre']]), text('Brand and model', 'Marque et modèle'), date('Bought on', 'Acheté le'), date('Warranty until', 'Garantie jusqu’au', true), money('Price', 'Prix'), file('Invoice', 'Facture'), { name: t('Manual (link)', 'Notice (lien)'), kind: K.LINK }] },
      { name: t('Repair', 'Réparation'), color: '#FFF0F4', fields: [title(), ref('Appliance', 'Équipement', 1), date(), money('Cost', 'Coût'), text('Done by', 'Réalisée par'), file('Invoice', 'Facture'), long('Note', 'Note')] },
    ], planner: 0 },

    { id: 'papers', group: 'home', name: t('Important papers', 'Papiers importants'), description: t('Identity papers, contracts and subscriptions: number, expiry date, where it is kept and a copy.', 'Pièces d’identité, contrats et abonnements : numéro, date d’expiration, lieu de rangement et copie.'), formats: [
      { name: t('Document', 'Document'), color: '#F4F0FF', sensitivity: PERSONAL, fields: [title(), pick('Type', 'Type', [['Identity card', 'Carte d’identité'], ['Passport', 'Passeport'], ['Driving licence', 'Permis de conduire'], ['Birth certificate', 'Acte de naissance'], ['Diploma', 'Diplôme'], ['Vehicle registration', 'Carte grise'], ['Property deed', 'Titre de propriété'], ['Other', 'Autre']]), text('Holder', 'Titulaire'), { ...text('Number', 'Numéro'), sensitivity: SENSITIVE }, date('Issued on', 'Délivré le'), date('Expires on', 'Expire le', true), text('Kept in', 'Rangé où'), file('Copy', 'Copie')] },
      { name: t('Contract or subscription', 'Contrat ou abonnement'), color: '#EAF8FA', fields: [title(), text('Provider', 'Fournisseur'), money(), pick('Every', 'Fréquence', [['Month', 'Mois'], ['Quarter', 'Trimestre'], ['Year', 'Année'], ['Once', 'Une fois']]), date('Next payment', 'Prochaine échéance', true), date('Ends on', 'Fin du contrat'), num('Notice (days)', 'Préavis (jours)'), file('Contract', 'Contrat')] },
    ], views: [{ name: t('All documents', 'Tous les documents'), layout: 'TABLE', format: 0 }] },

    // ── Family and friends ───────────────────────────────────────────────
    { id: 'family_health', group: 'family', name: t('Family health', 'Santé de la famille'), description: t('Appointments, treatments, vaccines and measurements of each family member. A personal record, not medical advice.', 'Rendez-vous, traitements, vaccins et mesures de chaque membre de la famille. Un carnet personnel, pas un avis médical.'), formats: [
      { name: t('Member', 'Membre'), color: '#EEF5FF', objectModel: true, sensitivity: SENSITIVE, fields: [name(), date('Born on', 'Né(e) le'), pick('Blood group', 'Groupe sanguin', [['A+', 'A+'], ['A−', 'A−'], ['B+', 'B+'], ['B−', 'B−'], ['AB+', 'AB+'], ['AB−', 'AB−'], ['O+', 'O+'], ['O−', 'O−']]), text('Allergies', 'Allergies'), text('Family doctor', 'Médecin traitant')] },
      { name: t('Appointment', 'Rendez-vous médical'), color: '#F4F0FF', sensitivity: SENSITIVE, fields: [title(), ref('For', 'Pour', 0), start(), end(), text('Practitioner', 'Praticien'), text('Place', 'Lieu'), long('Report', 'Compte rendu')] },
      { name: t('Treatment', 'Traitement'), color: '#FFF0F4', sensitivity: SENSITIVE, fields: [title('Medicine', 'Médicament'), ref('For', 'Pour', 0), text('Dose', 'Dose'), pick('When', 'Moment', [['Morning', 'Matin'], ['Noon', 'Midi'], ['Evening', 'Soir'], ['Bedtime', 'Coucher']], true), date('From', 'Du'), date('To', 'Au', true), file('Prescription', 'Ordonnance')] },
      { name: t('Vaccine', 'Vaccin'), color: '#EDF9F3', sensitivity: SENSITIVE, fields: [title('Vaccine', 'Vaccin'), ref('For', 'Pour', 0), date('Given on', 'Fait le'), date('Booster due', 'Rappel prévu', true), text('Place', 'Lieu')] },
      { name: t('Measurement', 'Mesure'), color: '#FFF5EB', sensitivity: SENSITIVE, fields: [title(), ref('For', 'Pour', 0), date(), num('Weight', 'Poids', 'kg'), num('Height', 'Taille', 'cm'), num('Temperature', 'Température', '°C'), text('Blood pressure', 'Tension')] },
    ], views: [{ name: t('Appointments', 'Rendez-vous'), layout: 'CALENDAR', format: 1 }, { name: t('Measurements', 'Mesures'), layout: 'TABLE', format: 4 }] },

    { id: 'kids', group: 'family', name: t('Children', 'Enfants'), description: t('Memories and first times, growth, school and activities of each child.', 'Souvenirs et premières fois, croissance, école et activités de chaque enfant.'), formats: [
      { name: t('Child', 'Enfant'), color: '#FDEFF7', objectModel: true, sensitivity: PERSONAL, fields: [title('First name', 'Prénom'), date('Born on', 'Né(e) le'), text('School', 'École'), text('Class', 'Classe')] },
      { name: t('Memory', 'Souvenir'), color: '#FBF7E9', sensitivity: PERSONAL, fields: [title(), ref('Child', 'Enfant', 0), date(), check('First time', 'Première fois'), long('Story', 'Récit'), file('Photo', 'Photo')] },
      { name: t('Growth', 'Croissance'), color: '#EDF9F3', sensitivity: PERSONAL, fields: [title(), ref('Child', 'Enfant', 0), date(), num('Height', 'Taille', 'cm'), num('Weight', 'Poids', 'kg')] },
      { name: t('Activity', 'Activité'), color: '#EEF5FF', fields: [title(), ref('Child', 'Enfant', 0), start(), end(), text('Place', 'Lieu'), text('Who takes them', 'Qui accompagne')] },
    ], views: [{ name: t('Activities', 'Activités'), layout: 'CALENDAR', format: 3 }, { name: t('Growth chart', 'Courbe de croissance'), layout: 'TABLE', format: 2 }] },

    { id: 'birthdays', group: 'family', name: t('Birthdays and gifts', 'Anniversaires et cadeaux'), description: t('The people who matter, their birthday and tastes, gift ideas and gifts already given.', 'Les personnes qui comptent, leur anniversaire et leurs goûts, les idées et les cadeaux déjà offerts.'), formats: [
      { name: t('Person', 'Personne'), color: '#FFF0F4', objectModel: true, sensitivity: PERSONAL, fields: [name(), date('Birthday', 'Anniversaire', true), pick('Relation', 'Relation', [['Family', 'Famille'], ['Friend', 'Ami'], ['Colleague', 'Collègue'], ['Neighbour', 'Voisin'], ['Other', 'Autre']]), text('Phone', 'Téléphone'), long('Tastes and ideas', 'Goûts et idées')] },
      { name: t('Gift', 'Cadeau'), color: '#FBF7E9', fields: [title('Gift', 'Cadeau'), ref('For', 'Pour', 0), pick('Occasion', 'Occasion', [['Birthday', 'Anniversaire'], ['Holiday', 'Fête'], ['Wedding', 'Mariage'], ['Birth', 'Naissance'], ['Other', 'Autre']]), date(), pick('Status', 'Statut', [['Idea', 'Idée'], ['Bought', 'Acheté'], ['Given', 'Offert']]), money('Price', 'Prix'), { name: t('Link', 'Lien'), kind: K.LINK }] },
    ], views: [{ name: t('Gifts', 'Cadeaux'), layout: 'TABLE', format: 1 }] },

    { id: 'pets', group: 'family', name: t('Pets', 'Animaux'), description: t('Each pet with its vet, care, vaccines, next reminders and weight.', 'Chaque animal avec son vétérinaire, ses soins, vaccins, prochains rappels et son poids.'), formats: [
      { name: t('Pet', 'Animal'), color: '#FFF5EB', objectModel: true, fields: [name(), pick('Species', 'Espèce', [['Dog', 'Chien'], ['Cat', 'Chat'], ['Bird', 'Oiseau'], ['Fish', 'Poisson'], ['Rabbit', 'Lapin'], ['Other', 'Autre']]), text('Breed', 'Race'), date('Born on', 'Né le'), text('Chip or tattoo', 'Puce ou tatouage'), text('Vet', 'Vétérinaire'), file('Photo', 'Photo')] },
      { name: t('Care or visit', 'Soin ou visite'), color: '#EEF5FF', fields: [title(), ref('Pet', 'Animal', 0), date(), pick('Type', 'Type', [['Vaccine', 'Vaccin'], ['Dewormer', 'Vermifuge'], ['Flea treatment', 'Antipuces'], ['Vet visit', 'Visite'], ['Grooming', 'Toilettage'], ['Other', 'Autre']]), date('Next reminder', 'Prochain rappel', true), money('Cost', 'Coût'), long('Note', 'Note')] },
      { name: t('Weighing', 'Pesée'), color: '#EDF9F3', fields: [title(), ref('Pet', 'Animal', 0), date(), num('Weight', 'Poids', 'kg')] },
    ] },

    { id: 'lending', group: 'family', name: t('Lent and borrowed', 'Prêts et emprunts'), description: t('What you lent or borrowed, to whom, and when it should come back.', 'Ce que vous avez prêté ou emprunté, à qui, et quand cela doit revenir.'), formats: [
      { name: t('Loan', 'Prêt'), color: '#EAF8FA', fields: [title('Thing', 'Objet'), check('Returned', 'Rendu'), pick('Direction', 'Sens', [['I lent it', 'J’ai prêté'], ['I borrowed it', 'J’ai emprunté']]), text('Person', 'Personne'), date('On', 'Le'), date('Back by', 'Retour prévu'), file('Photo', 'Photo'), text('Note', 'Note')] },
    ], views: [{ name: t('To get back', 'À récupérer'), layout: 'TASKS', format: 0 }] },

    // ── Household money ──────────────────────────────────────────────────
    { id: 'budget', group: 'money', name: t('Household budget', 'Budget du foyer'), description: t('Envelopes with a monthly amount, spending and income, and week, month and year totals.', 'Des enveloppes avec un montant par mois, les dépenses et les revenus, et les totaux de la semaine, du mois et de l’année.'), formats: [
      { name: t('Envelope', 'Enveloppe'), color: '#EDF9F3', objectModel: true, fields: [name(), money('Planned per month', 'Prévu par mois'), pick('Kind', 'Nature', [['Needs', 'Besoins'], ['Wants', 'Envies'], ['Savings', 'Épargne']])] },
      { name: t('Spending', 'Dépense'), color: '#FFF0F4', fields: [title(), money(), ref('Envelope', 'Enveloppe', 0), date(), pick('Paid with', 'Payé par', [['Cash', 'Espèces'], ['Card', 'Carte'], ['Mobile money', 'Mobile money'], ['Transfer', 'Virement']]), text('Note', 'Note')] },
      { name: t('Income', 'Revenu'), color: '#F1F8ED', fields: [title(), money(), date(), pick('Source', 'Source', [['Salary', 'Salaire'], ['Sale', 'Vente'], ['Gift', 'Don'], ['Other', 'Autre']]), text('Note', 'Note')] },
    ], periodTotals: 1 },

    { id: 'debts', group: 'money', name: t('Debts and savings groups', 'Dettes et tontines'), description: t('What you owe and what you are owed, repayments, and savings-group contributions with your turn.', 'Ce que vous devez et ce qu’on vous doit, les remboursements, et les cotisations de tontine avec votre tour.'), formats: [
      { name: t('Debt', 'Dette'), color: '#FFF5EB', objectModel: true, fields: [title(), pick('Direction', 'Sens', [['I owe', 'Je dois'], ['I am owed', 'On me doit']]), text('Person or lender', 'Personne ou organisme'), money('Amount', 'Montant'), date('Since', 'Depuis le'), date('Due by', 'Échéance', true), check('Settled', 'Soldée')] },
      { name: t('Savings group', 'Tontine'), color: '#F4F0FF', objectModel: true, fields: [name(), money('Contribution', 'Cotisation'), pick('Every', 'Fréquence', [['Week', 'Semaine'], ['Month', 'Mois'], ['Other', 'Autre']]), num('Members', 'Membres'), date('My turn', 'Mon tour', true), text('Organiser', 'Responsable')] },
      { name: t('Repayment', 'Remboursement'), color: '#EDF9F3', fields: [title(), ref('Debt', 'Dette', 0), money(), date(), text('Note', 'Note')] },
      { name: t('Contribution', 'Cotisation'), color: '#EEF5FF', fields: [title(), ref('Savings group', 'Tontine', 1), money(), date(), check('Paid', 'Payée'), file('Receipt', 'Reçu')] },
    ] },

    { id: 'valuables', group: 'money', name: t('Home inventory', 'Inventaire des biens'), description: t('Valuable things with photo, invoice, serial number and value, useful for insurance.', 'Les biens de valeur avec photo, facture, numéro de série et valeur, utile pour l’assurance.'), formats: [
      { name: t('Belonging', 'Bien'), color: '#F1F5FA', objectModel: true, fields: [name(), pick('Category', 'Catégorie', [['Electronics', 'Électronique'], ['Appliance', 'Électroménager'], ['Furniture', 'Meuble'], ['Jewellery', 'Bijou'], ['Vehicle', 'Véhicule'], ['Tool', 'Outil'], ['Other', 'Autre']]), text('Room', 'Pièce'), money('Value', 'Valeur'), date('Bought on', 'Acheté le'), text('Serial number', 'Numéro de série'), date('Warranty until', 'Garantie jusqu’au'), file('Photo', 'Photo'), file('Invoice', 'Facture')] },
    ], views: [{ name: t('Inventory', 'Inventaire'), layout: 'TABLE', format: 0 }] },

    // ── Leisure and well-being ───────────────────────────────────────────
    { id: 'journal', group: 'life', name: t('Personal journal', 'Journal personnel'), description: t('One page a day: mood, what you are grateful for, your story and a photo.', 'Une page par jour : humeur, ce qui vous rend reconnaissant, votre récit et une photo.'), formats: [
      { name: t('Page', 'Page'), color: '#F8F0FA', sensitivity: PERSONAL, fields: [title(), date('Day', 'Jour', true), pick('Mood', 'Humeur', [['Great', 'Très bien'], ['Good', 'Bien'], ['So-so', 'Moyen'], ['Not good', 'Pas bien'], ['Hard', 'Difficile']]), text('Grateful for', 'Reconnaissant pour'), long('Story', 'Récit'), file('Photo', 'Photo')] },
    ] },

    { id: 'habits', group: 'life', name: t('Habits', 'Habitudes'), description: t('Habits that come back every day or on some days, ticked day by day, with a day view and a calendar.', 'Des habitudes qui reviennent chaque jour ou certains jours, cochées jour par jour, avec une vue du jour et un calendrier.'), formats: [
      { name: t('Habit', 'Habitude'), color: '#E9F8F4', fields: tasks },
    ], planner: 0 },

    { id: 'watchlist', group: 'life', name: t('Books, films and series', 'Lectures, films et séries'), description: t('What to read or watch, what you are on, your rating and your opinion.', 'Ce qu’il faut lire ou voir, ce qui est en cours, votre note et votre avis.'), formats: [
      { name: t('Work', 'Œuvre'), color: '#EFEFFD', fields: [title(), pick('Type', 'Type', [['Book', 'Livre'], ['Film', 'Film'], ['Series', 'Série'], ['Documentary', 'Documentaire'], ['Podcast', 'Podcast'], ['Game', 'Jeu']]), { ...pick('Status', 'Statut', [['To watch or read', 'À voir ou lire'], ['In progress', 'En cours'], ['Finished', 'Terminé'], ['Dropped', 'Abandonné']]), showInList: true }, text('Author or director', 'Auteur ou réalisateur'), num('Rating (out of 5)', 'Note (sur 5)'), long('Opinion', 'Avis'), text('Recommended by', 'Recommandé par'), { name: t('Link', 'Lien'), kind: K.LINK }] },
    ], views: [{ name: t('My list', 'Ma liste'), layout: 'TABLE', format: 0 }] },

    { id: 'travel', group: 'life', name: t('Trips', 'Voyages'), description: t('Each trip with its stages on a calendar, a packing list to tick and its spending.', 'Chaque voyage avec ses étapes sur un calendrier, une liste de bagages à cocher et ses dépenses.'), formats: [
      { name: t('Trip', 'Voyage'), color: '#EFF8FF', objectModel: true, fields: [name(), text('Destination', 'Destination'), date('Leaving', 'Départ', true), date('Back', 'Retour'), money('Budget', 'Budget'), long('Notes', 'Notes')] },
      { name: t('Stage', 'Étape'), color: '#FBF1E8', fields: [title(), ref('Trip', 'Voyage', 0), start(), end(), text('Place', 'Lieu'), text('Booking', 'Réservation'), file('Ticket or voucher', 'Billet ou bon')] },
      { name: t('Packing', 'Bagage'), color: '#F7FBEA', fields: [title('Thing', 'Objet'), check('Packed', 'Dans la valise'), ref('Trip', 'Voyage', 0), pick('Category', 'Catégorie', [['Clothes', 'Vêtements'], ['Toiletries', 'Toilette'], ['Papers', 'Papiers'], ['Electronics', 'Électronique'], ['Health', 'Santé'], ['Other', 'Autre']])] },
      { name: t('Trip spending', 'Dépense de voyage'), color: '#FFF0F4', fields: [title(), money(), ref('Trip', 'Voyage', 0), date(), pick('Category', 'Catégorie', [['Transport', 'Transport'], ['Lodging', 'Logement'], ['Food', 'Repas'], ['Visits', 'Visites'], ['Other', 'Autre']])] },
    ], views: [{ name: t('Itinerary', 'Itinéraire'), layout: 'CALENDAR', format: 1 }, { name: t('Packing list', 'Liste de bagages'), layout: 'TASKS', format: 2 }] },

    { id: 'garden', group: 'life', name: t('Garden and plants', 'Jardin et plantes'), description: t('Your plants, watering and care that come back on their own, and the harvests.', 'Vos plantes, l’arrosage et les soins qui reviennent tout seuls, et les récoltes.'), formats: [
      { name: t('Care', 'Soin'), color: '#EAF8FA', fields: tasks },
      { name: t('Plant', 'Plante'), color: '#F1F8ED', objectModel: true, fields: [name(), text('Variety', 'Variété'), text('Spot', 'Emplacement'), date('Planted on', 'Planté le'), pick('Light', 'Exposition', [['Full sun', 'Plein soleil'], ['Partial shade', 'Mi-ombre'], ['Shade', 'Ombre']]), file('Photo', 'Photo'), long('Tips', 'Conseils')] },
      { name: t('Harvest', 'Récolte'), color: '#FFF5EB', fields: [title(), ref('Plant', 'Plante', 1), date(), num('Quantity', 'Quantité', 'kg'), text('Note', 'Note')] },
    ], planner: 0 },

    { id: 'car', group: 'life', name: t('Car', 'Voiture'), description: t('Fuel, servicing and repairs with mileage, insurance and inspection dates.', 'Pleins, entretiens et réparations avec le kilométrage, l’assurance et le contrôle technique.'), formats: [
      { name: t('Vehicle', 'Véhicule'), color: '#F1F5FA', objectModel: true, fields: [name(), text('Make and model', 'Marque et modèle'), text('Plate', 'Immatriculation'), num('Year', 'Année'), date('Insured until', 'Assurance jusqu’au', true), date('Inspection until', 'Contrôle technique jusqu’au'), file('Registration', 'Carte grise')] },
      { name: t('Fuel', 'Plein'), color: '#EAF8FA', fields: [title(), money(), ref('Vehicle', 'Véhicule', 0), date(), num('Mileage', 'Kilométrage', 'km'), num('Litres', 'Litres', 'L'), text('Station', 'Station')] },
      { name: t('Service or repair', 'Entretien ou réparation'), color: '#FFF5EB', fields: [title(), money('Cost', 'Coût'), ref('Vehicle', 'Véhicule', 0), date(), num('Mileage', 'Kilométrage', 'km'), pick('Type', 'Type', [['Oil change', 'Vidange'], ['Tyres', 'Pneus'], ['Brakes', 'Freins'], ['Battery', 'Batterie'], ['Service', 'Révision'], ['Repair', 'Réparation'], ['Other', 'Autre']]), text('Garage', 'Garage'), num('Next service at', 'Prochain entretien à', 'km'), file('Invoice', 'Facture')] },
    ], periodTotals: 1 },
  ];
}
