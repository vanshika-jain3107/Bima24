export type Language = "hi" | "hinglish" | "en";

export interface Translations {
  appName: string;
  tagline: string;
  // Home
  btnAddPolicy: string;
  btnDueTomorrow: string;
  btnSearchExport: string;
  // Sync
  statusSynced: string;
  statusSyncing: string;
  statusPending: string;
  statusOffline: string;
  // Auth
  loginTitle: string;
  emailLabel: string;
  passwordLabel: string;
  btnLogin: string;
  loggingIn: string;
  loginError: string;
  logout: string;
  privacyNotice: string;
  // Add Policy
  addPolicyTitle: string;
  vehicleNumberLabel: string;
  vehicleNumberPlaceholder: string;
  insurerNameLabel: string;
  policyTypeLabel: string;
  startDateLabel: string;
  renewalDateLabel: string;
  clientNameLabel: string;
  clientPhoneLabel: string;
  referenceNameLabel: string;
  notesLabel: string;
  btnSave: string;
  saving: string;
  saveSuccess: string;
  savedOffline: string;
  // Review & Auditor
  reviewTitle: string;
  saveAll: string;
  applySuggestion: string;
  hasErrors: string;
  duplicateAction: string;
  auditPassed: string;
  // Search & List
  searchTitle: string;
  searchPlaceholder: string;
  noPoliciesFound: string;
  filterAll: string;
  filterActive: string;
  filterRenewed: string;
  editPolicy: string;
  markRenewed: string;
  callClient: string;
  // Due
  dueTomorrowTitle: string;
  dueWeekTitle: string;
  tabTomorrow: string;
  tabWeek: string;
  noDuePolicies: string;
  speakAloud: string;
  stopSpeaking: string;
  snoozeOneHour: string;
  done: string;
  // Common
  tryAgain: string;
  cancel: string;
  ok: string;
  error: string;
  loading: string;
}
