import { createContext, useContext, useState, useCallback, ReactNode } from "react";

type Lang = "hi" | "en";
const D: Record<string, [string, string]> = {
  // [hi, en]
  app: ["समाधान डेस्क", "Samadhan Desk"],
  signin: ["लॉग इन करें", "Sign in"], email: ["ईमेल", "Email"], password: ["पासवर्ड", "Password"], signout: ["बाहर निकलें", "Sign out"],
  signin_help: ["अपना ईमेल और पासवर्ड डालें। पासवर्ड भूल गए हों तो अपने पंचायत प्रशासक से नया पासवर्ड माँगें।", "Enter your email and password. If you forgot it, ask your panchayat admin for a new one."],
  bad_login: ["ईमेल या पासवर्ड ग़लत है। दोबारा जाँचें।", "Email or password is wrong. Check and try again."],
  demo_login: ["डेमो के लिए एक भूमिका चुनें", "Pick a role to try the demo"],
  blocked: ["यह खाता अभी बंद है। कृपया अपने प्रशासक से संपर्क करें।", "This account is switched off. Please contact your admin."],
  no_access: ["इस खाते से कोई पंचायत जुड़ी नहीं है। प्रशासक से संपर्क करें।", "No panchayat is linked to this account. Contact your admin."],
  set_password: ["नया पासवर्ड बनाइए", "Set a new password"],
  set_password_help: ["पहली बार आए हैं। आगे बढ़ने से पहले अपना पासवर्ड बदलें (कम से कम 8 अक्षर)।", "First time here. Change your password before you continue (at least 8 characters)."],
  new_password: ["नया पासवर्ड", "New password"], save_password: ["पासवर्ड सहेजें", "Save password"], pw_short: ["पासवर्ड कम से कम 8 अक्षर का होना चाहिए।", "Password must be at least 8 characters."],
  // nav
  nav_dashboard: ["डैशबोर्ड", "Dashboard"], nav_mine: ["मेरे केस", "My cases"], nav_all: ["सभी केस", "All cases"], nav_new: ["नया केस", "New case"],
  nav_team: ["टीम", "Team"], nav_settings: ["सेटिंग", "Settings"], nav_agent: ["वॉइस एजेंट", "Voice agent"],
  // statuses
  nav_reports: ["रिपोर्ट", "Reports"], rp_hint: ["समय, कॉलम और फ़िल्टर चुनें, फिर Excel या PDF डाउनलोड करें।", "Choose the period, columns and filters, then download Excel or PDF."],
  rp_period: ["समय अवधि", "Period"], rp_r_today: ["आज", "Today"], rp_r_7: ["पिछले 7 दिन", "Last 7 days"], rp_r_30: ["पिछले 30 दिन", "Last 30 days"], rp_r_month: ["इस महीने", "This month"], rp_r_lastmonth: ["पिछला महीना", "Last month"], rp_r_fy: ["इस वित्त वर्ष (अप्रैल से)", "This financial year (from April)"], rp_r_custom: ["अपनी तारीख़ें", "Custom dates"],
  rp_by: ["तारीख़ किस आधार पर", "Date based on"], rp_by_created: ["दर्ज होने की तारीख़", "Date registered"], rp_by_resolved: ["हल होने की तारीख़", "Date resolved"], rp_filters: ["फ़िल्टर", "Filters"], rp_cols: ["कौन से कॉलम चाहिए", "Columns to include"],
  rp_all_cols: ["सभी कॉलम", "All columns"], rp_default_cols: ["सामान्य कॉलम", "Usual columns"], rp_cases: ["केस", "cases"], rp_excel: ["Excel डाउनलोड", "Download Excel"], rp_pdf: ["PDF बनाएँ", "Make PDF"],
  rp_pdf_hint: ["PDF के लिए खुलने वाली विंडो में 'PDF के रूप में सहेजें' (Save as PDF) चुनें।", "For PDF, choose 'Save as PDF' in the print window that opens."], rp_none: ["इस चुनाव में कोई केस नहीं", "No cases for this choice"], rp_pick_cols: ["कम से कम एक कॉलम चुनें", "Pick at least one column"],
  rp_preview: ["पहले केस दिख रहे हैं", "Preview shows the first"], rp_truncated: ["10,000 से ज़्यादा केस हैं; सिर्फ़ पहले 10,000 लिए गए। समय अवधि घटाएँ।", "More than 10,000 cases match; only the first 10,000 are included. Shorten the period."],
  dim_status: ["स्थिति", "Status"], dim_priority: ["प्राथमिकता", "Priority"], dim_source: ["कहाँ से आया", "Source"], dim_department: ["विभाग", "Department"], dim_ward: ["वार्ड", "Ward"], dim_category: ["शिकायत का प्रकार", "Type of complaint"], dim_assignee: ["अधिकारी", "Officer"],
  ms_open: ["खुले केस", "Open cases"], ms_overdue: ["समय निकले केस", "Overdue cases"], ms_created: ["नए आए", "New cases"], ms_resolved: ["हल हुए", "Resolved"], ms_total: ["कुल केस", "All cases"],
  ch_bars: ["पट्टियाँ", "Bars"], ch_column: ["खड़े स्तंभ", "Columns"], ch_pie: ["पाई", "Pie"], ch_donut: ["डोनट", "Donut"], ch_area: ["क्षेत्र", "Area"], ch_line: ["रेखा", "Line"],
  w_add: ["नया चार्ट जोड़ें", "Add a chart"], w_remove: ["हटाएँ", "Remove"], w_show: ["दिखाएँ", "Show"], w_by: ["के अनुसार", "grouped by"], w_chart: ["चार्ट का रूप", "Chart type"], w_sort: ["क्रम", "Order"],
  w_sort_desc: ["ज़्यादा से कम", "Highest first"], w_sort_asc: ["कम से ज़्यादा", "Lowest first"], w_sort_name: ["नाम से", "By name"], w_others: ["अन्य", "Others"], w_reset: ["चार्ट पहले जैसे करें", "Reset charts"],
  d_all_depts: ["सभी विभाग", "All departments"], w_none: ["इस चुनाव में दिखाने को कुछ नहीं", "Nothing to show for this choice"],
  more_filters: ["और फ़िल्टर", "More filters"], clear_filters: ["फ़िल्टर हटाएँ", "Clear filters"], f_priority: ["प्राथमिकता", "Priority"], f_assignee: ["ज़िम्मेदार", "Assigned to"],
  f_source: ["कहाँ से आया", "Source"],  f_from: ["से तारीख़", "From date"], f_to: ["तक तारीख़", "To date"],
  f_any: ["कोई भी", "Any"], f_nobody: ["किसी को नहीं सौंपा", "Not assigned"], sort_by: ["क्रम", "Sort"], so_default: ["सुझाया हुआ", "Suggested"], so_newest: ["सबसे नया पहले", "Newest first"],
  so_oldest: ["सबसे पुराना पहले", "Oldest first"], so_due: ["समय-सीमा पास पहले", "Due soonest"], so_priority: ["ज़रूरी पहले", "Most urgent first"], so_number: ["केस नंबर (बड़ा पहले)", "Case number"],
  just_in: ["अभी आया", "Just in"], s_new: ["नया", "New"], s_assigned: ["सौंपा गया", "Assigned"], s_in_progress: ["काम चालू", "In progress"], s_resolved: ["हल हुआ", "Resolved"], s_closed: ["बंद", "Closed"],
  p_urgent: ["अति आवश्यक", "Urgent"], p_high: ["ज़रूरी", "High"], p_normal: ["सामान्य", "Normal"], p_low: ["कम", "Low"],
  overdue: ["समय निकल गया", "Overdue"], due: ["अंतिम तिथि", "Due"],
  // case
  case: ["केस", "Case"], search: ["नंबर या शब्द से खोजें", "Search by number or words"], all: ["सभी", "All"], open: ["खुले", "Open"],
  assigned_to: ["ज़िम्मेदार", "Assigned to"], unassigned: ["अभी किसी को नहीं सौंपा", "Not assigned yet"], department: ["विभाग", "Department"],
  category: ["प्रकार", "Type"], ward: ["वार्ड", "Ward"], location: ["जगह", "Location"], priority: ["प्राथमिकता", "Priority"],
  reporter: ["शिकायतकर्ता", "Complainant"], phone: ["फ़ोन", "Phone"], show_phone: ["पूरा नंबर देखें", "Show full number"], call: ["फ़ोन करें", "Call"],
  source: ["कहाँ से आया", "Source"], src_agent: ["वॉइस एजेंट", "Voice agent"], src_manual: ["दफ़्तर में दर्ज", "Entered at office"],
  description: ["विवरण", "Details"], timeline: ["अब तक की कार्रवाई", "What has happened"], proof: ["सबूत और फ़ोटो", "Proof and photos"],
  add_photo: ["फ़ोटो जोड़ें", "Add photo"], uploading: ["अपलोड हो रहा है…", "Uploading…"], no_proof: ["अभी कोई फ़ोटो नहीं जोड़ी गई है।", "No photos added yet."],
  add_note: ["टिप्पणी लिखें", "Add a note"], note_ph: ["यहाँ लिखें कि क्या हुआ या क्या करना है", "Write what happened or what needs doing"], post_note: ["टिप्पणी जोड़ें", "Post note"],
  reassign: ["किसी और को सौंपें", "Reassign"], assign: ["सौंपें", "Assign"], choose_dept: ["विभाग चुनें", "Choose department"], choose_person: ["व्यक्ति चुनें", "Choose person"],
  start_work: ["काम शुरू करें", "Start work"], mark_resolved: ["हल हुआ दर्ज करें", "Mark resolved"], close_case: ["केस बंद करें", "Close case"], reopen: ["फिर से खोलें", "Reopen"], put_back: ["वापस रखें (काम रोकें)", "Put back (pause work)"],
  resolution_note: ["क्या समाधान किया गया? (शिकायतकर्ता को बताया जाएगा)", "What was done? (the complainant will be told)"],
  confirm: ["पक्का करें", "Confirm"], cancel: ["रद्द करें", "Cancel"], save: ["सहेजें", "Save"], saved: ["सहेज लिया", "Saved"], back: ["वापस", "Back"], retry: ["फिर कोशिश करें", "Try again"],
  loading: ["लोड हो रहा है…", "Loading…"], nothing: ["यहाँ कुछ नहीं है।", "Nothing here."], failed: ["यह नहीं हो सका:", "Could not do that:"],
  empty_cases: ["इस सूची में कोई केस नहीं है। फ़िल्टर बदलकर देखें।", "No cases in this list. Try changing the filters."],
  empty_mine: ["आपके नाम कोई खुला केस नहीं है। अच्छा काम!", "No open case is assigned to you. Nice work!"],
  // new case
  new_case_title: ["नया केस दर्ज करें", "Register a new case"], f_title: ["समस्या एक पंक्ति में", "Problem in one line"], f_desc: ["पूरी जानकारी", "Full details"],
  f_name: ["शिकायतकर्ता का नाम", "Complainant name"], f_phone: ["फ़ोन नंबर", "Phone number"], f_loc: ["जगह या पता", "Location or landmark"], f_cat: ["समस्या का प्रकार", "Type of problem"],
  auto_pick: ["अपने आप चुनें", "Pick automatically"], create_case: ["केस दर्ज करें", "Register case"], created_ok: ["केस दर्ज हो गया। नंबर:", "Case registered. Number:"], title_needed: ["समस्या एक पंक्ति में लिखना ज़रूरी है।", "Please describe the problem in one line."],
  // dashboard
  d_open: ["खुले केस", "Open cases"], d_overdue: ["समय निकले केस", "Overdue cases"], d_unassigned: ["बिना ज़िम्मेदार", "Not assigned"], d_resolved: ["हल हुए", "Resolved"],
  d_created: ["नए आए", "New cases"], d_sla: ["समय पर हल", "Resolved on time"], d_avg: ["औसत समय (घंटे)", "Average time (hours)"], d_days: ["पिछले दिन", "Last days"],
  d_by_dept: ["विभाग के अनुसार", "By department"], d_by_ward: ["वार्ड के अनुसार", "By ward"], d_attention: ["तुरंत ध्यान दें", "Needs attention now"], d_trend: ["रोज़ आए और हल हुए", "Opened and resolved each day"],
  d_none_attention: ["कोई केस देर से नहीं चल रहा।", "No case is running late."],
  // team
  t_add: ["नया सदस्य जोड़ें", "Add a team member"], t_name: ["पूरा नाम", "Full name"], t_role: ["भूमिका", "Role"], t_active: ["चालू", "Active"], t_off: ["बंद", "Switched off"],
  r_tenant_admin: ["प्रशासक", "Admin"], r_supervisor: ["सुपरवाइज़र (सब देखता है)", "Supervisor (sees all)"], r_officer: ["कर्मचारी (अपने विभाग के केस)", "Staff (own department)"], r_viewer: ["दर्शक (सिर्फ़ देख सकता है)", "Viewer (read only)"],
  r_short_tenant_admin: ["प्रशासक", "Admin"], r_short_supervisor: ["सुपरवाइज़र", "Supervisor"], r_short_officer: ["कर्मचारी", "Staff"], r_short_viewer: ["दर्शक", "Viewer"],
  reset_pw: ["नया पासवर्ड बनाएँ", "Reset password"], switch_off: ["खाता बंद करें", "Switch off"], switch_on: ["खाता चालू करें", "Switch on"],
  inv_how: ["खाता कैसे बनाएँ?", "How should they get access?"],
  inv_email: ["ईमेल पर निमंत्रण भेजें (सुझाया गया)", "Email an invitation (recommended)"],
  inv_link: ["लिंक बनाएँ, मैं WhatsApp/SMS से भेजूँगा", "Make a link, I will send it by WhatsApp/SMS"],
  inv_pw: ["अस्थायी पासवर्ड दें", "Give a temporary password"],
  inv_email_help: ["व्यक्ति को ईमेल पर एक लिंक मिलेगा। लिंक खोलने से ईमेल सही साबित होता है, फिर वे अपना पासवर्ड खुद चुनते हैं।", "They get a link by email. Opening it proves the email is right, then they choose their own password."],
  inv_link_help: ["ईमेल नहीं जाएगा। आपको एक बार का लिंक मिलेगा। लिंक खोलकर व्यक्ति अपना पासवर्ड चुनेगा।", "No email is sent. You get a one-time link. They open it and choose their password."],
  inv_sent_title: ["निमंत्रण भेज दिया", "Invitation sent"], inv_sent: ["{e} के ईमेल पर निमंत्रण भेजा गया। लिंक खोलकर वे पासवर्ड चुनेंगे।", "An invitation was emailed to {e}. They open it and choose a password."],
  inv_link_title: ["निमंत्रण लिंक", "Invitation link"], inv_link_share: ["यह लिंक सिर्फ़ उसी व्यक्ति को भेजें। इसे खोलने वाला इस खाते में जा सकता है।", "Send this link only to that person. Whoever opens it can get into this account."],
  inv_failed: ["ईमेल नहीं जा सका। इसके बजाय लिंक बनाएँ या अस्थायी पासवर्ड दें।", "The email could not be sent. Make a link or give a temporary password instead."],
  inv_pending: ["निमंत्रण बाकी", "Invite pending"], inv_resend: ["निमंत्रण दोबारा भेजें", "Resend invite"], inv_resend_link: ["नया लिंक", "New link"],
  forgot: ["पासवर्ड भूल गए?", "Forgot password?"], forgot_title: ["पासवर्ड वापस पाएँ", "Reset your password"],
  forgot_help: ["अपना ईमेल लिखें। हम एक लिंक भेजेंगे जिससे नया पासवर्ड बनेगा।", "Enter your email. We will send a link to set a new password."],
  forgot_send: ["लिंक भेजें", "Send link"], forgot_done: ["अगर यह ईमेल हमारे पास है तो लिंक भेज दिया गया है। इनबॉक्स और स्पैम देखें।", "If this email is registered, a link has been sent. Check inbox and spam."],
  back_signin: ["साइन इन पर वापस", "Back to sign in"],
  link_expired: ["यह लिंक पुराना हो गया है या पहले ही इस्तेमाल हो चुका है। अपने प्रशासक से नया निमंत्रण माँगें, या 'पासवर्ड भूल गए?' इस्तेमाल करें।", "This link has expired or was already used. Ask your admin for a new invitation, or use 'Forgot password?'."],
  link_error: ["लिंक काम नहीं कर रहा। दोबारा कोशिश करें।", "The link did not work. Try again."],
  temp_pw: ["अस्थायी पासवर्ड", "Temporary password"], temp_pw_help: ["यह पासवर्ड अभी सिर्फ़ एक बार दिख रहा है। इसे व्यक्ति को सुरक्षित तरीके से दें। पहली बार लॉग इन पर उन्हें इसे बदलना होगा।", "This password is shown only once. Give it to the person safely. They must change it at first sign-in."],
  copy: ["कॉपी करें", "Copy"], copied: ["कॉपी हो गया", "Copied"], done: ["हो गया", "Done"],
  // settings
  set_title: ["पंचायत की सेटिंग", "Panchayat settings"], set_agent: ["वॉइस एजेंट की जानकारी", "Voice agent details"], agent_name: ["एजेंट का नाम", "Agent name"], office_hours: ["दफ़्तर का समय", "Office hours"],
  helpline: ["हेल्पलाइन नंबर", "Helpline number"], panchayat_phone: ["पंचायत का फ़ोन", "Panchayat phone"], set_sla: ["समय-सीमा (घंटों में)", "Time limit (hours)"], sla_help: ["हर प्रकार की समस्या को कितने घंटों में देखना है। देर होने पर केस अपने आप सुपरवाइज़र के पास पहुँचता है।", "Hours allowed per type of problem. Late cases go up to the supervisor automatically."],
  ai_triage: ["AI से समस्या का प्रकार पहचानना", "Let AI suggest the problem type"],
  // agent connect
  ag_title: ["वॉइस एजेंट को जोड़ें", "Connect the voice agent"], ag_key: ["एजेंट की API कुंजी", "Agent API key"], ag_url: ["API का पता", "API address"], ag_rotate: ["नई कुंजी बनाएँ", "Generate new key"],
  ag_rotate_warn: ["नई कुंजी बनने पर पुरानी कुंजी तुरंत बंद हो जाएगी। वॉइस एजेंट में नई कुंजी डालनी होगी।", "The old key stops working immediately. You must paste the new key into the voice agent."],
  ag_key_once: ["यह कुंजी सिर्फ़ अभी दिख रही है। इसे कॉपी कर लें।", "This key is shown only now. Copy it."],
  ag_tools: ["Sarvam में डालने के लिए टूल", "Tools to add in Sarvam"],
  change_pw: ["मेरा पासवर्ड बदलें", "Change my password"], pw_mismatch: ["दोनों पासवर्ड एक जैसे नहीं हैं।", "The two passwords do not match."], confirm_password: ["पासवर्ड दोबारा लिखें", "Type the password again"],
  // roles and team editing
  nav_roles: ["भूमिकाएँ", "Roles"], t_edit: ["बदलें", "Edit"], t_edit_title: ["सदस्य की जानकारी बदलें", "Edit team member"], t_you: ["आप", "You"],
  t_open_warn: ["इनके नाम {n} खुले केस हैं। भूमिका बदलने पर ये केस इन्हीं के पास रहेंगे। चाहें तो पहले उन्हें किसी और को सौंप दें।", "They hold {n} open case(s). If you change the role, the cases stay with them. You may want to reassign them first."],
  t_locked: ["आपसे ज़्यादा अधिकार वाला खाता", "Account with more access than yours"],
  rl_title: ["भूमिकाएँ और अनुमतियाँ", "Roles and permissions"], rl_help: ["हर भूमिका तय करती है कि व्यक्ति क्या देख और कर सकता है। आप किसी को अपने से ज़्यादा अधिकार नहीं दे सकते।", "Each role decides what a person can see and do. You cannot give anyone more than you have."],
  rl_new: ["नई भूमिका बनाएँ", "Create a role"], rl_copy: ["नक़ल बनाएँ", "Copy"], rl_preset: ["तैयार भूमिका", "Built-in"], rl_people: ["सदस्य", "People"], rl_delete: ["हटाएँ", "Delete"],
  rl_name_hi: ["नाम (हिंदी)", "Name (Hindi)"], rl_name_en: ["नाम (English)", "Name (English)"], rl_sees: ["कौन से केस दिखें", "Which cases they see"],
  sc_all: ["पंचायत के सभी केस", "All cases in the panchayat"], sc_department: ["सिर्फ़ अपने विभाग के केस", "Only their own department's cases"], sc_assigned: ["सिर्फ़ अपने नाम के केस", "Only cases assigned to them"],
  st_any: ["किसी भी केस की स्थिति बदल सकते हैं", "Can change status of any visible case"], st_own: ["सिर्फ़ अपने केस की स्थिति बदल सकते हैं", "Can change status only of their own cases"],
  rl_can: ["वे क्या कर सकते हैं", "What they can do"], rl_summary: ["सारांश", "Summary"], rl_no_more: ["यह अनुमति आपके पास नहीं है, इसलिए आप किसी को नहीं दे सकते।", "You do not have this permission, so you cannot give it."],
  rl_in_use: ["इस भूमिका में अभी लोग हैं। पहले उन्हें दूसरी भूमिका दें।", "People still have this role. Move them to another role first."],
  rl_confirm_del: ["यह भूमिका हटानी है?", "Delete this role?"], rl_locked_note: ["तैयार भूमिका बदली नहीं जा सकती। नक़ल बनाकर बदलाव करें।", "Built-in roles cannot be changed. Copy it, then edit the copy."],
  pm_case_create: ["नया केस दर्ज करना", "Register new cases"], pm_case_comment: ["टिप्पणी और फ़ोटो जोड़ना", "Add notes and photos"], pm_case_status: ["केस की स्थिति बदलना", "Change case status"],
  pm_case_reopen_close: ["केस बंद करना और फिर खोलना", "Close and reopen cases"], pm_case_assign: ["केस किसी और को सौंपना", "Reassign cases"], pm_case_phone: ["शिकायतकर्ता का पूरा फ़ोन नंबर देखना", "See the full phone number"],
  pm_assignable: ["केस सौंपे जा सकते हैं", "Can be assigned cases"], pm_receives_cases: ["अपने विभाग के नए केस अपने आप मिलें", "Gets new cases of their department automatically"],
  pm_dashboard_view: ["डैशबोर्ड देखना", "See the dashboard"], pm_team_manage: ["टीम जोड़ना और बदलना", "Add and change team members"], pm_roles_manage: ["भूमिकाएँ बनाना और बदलना", "Create and change roles"], pm_settings_manage: ["सेटिंग, वॉइस एजेंट और API कुंजी", "Settings, voice agent and API key"],
  // platform
  pl_overview: ["सारांश", "Overview"], pl_tenants: ["पंचायतें", "Panchayats"], pl_usage: ["उपयोग और खर्च", "Usage and cost"], pl_health: ["प्लेटफ़ॉर्म की सेहत", "Platform health"], pl_settings: ["प्लेटफ़ॉर्म सेटिंग", "Platform settings"], pl_audit: ["गतिविधि लॉग", "Activity log"],
};
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: string) => string }>({ lang: "hi", setLang: () => {}, t: (k) => k });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setL] = useState<Lang>(() => (localStorage.getItem("sd_lang") as Lang) || "hi");
  const setLang = useCallback((l: Lang) => { localStorage.setItem("sd_lang", l); document.documentElement.lang = l; setL(l); }, []);
  const t = useCallback((k: string) => { const e = D[k]; return e ? e[lang === "hi" ? 0 : 1] : k; }, [lang]);
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx);

export const fmtDate = (iso?: string | null, lang: Lang = "hi") =>
  iso ? new Date(iso).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : "";
export const fmtDateTime = (iso?: string | null, lang: Lang = "hi") =>
  iso ? new Date(iso).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "";
export function ago(iso: string, lang: Lang) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return lang === "hi" ? "अभी" : "just now";
  if (m < 60) return lang === "hi" ? `${m} मिनट पहले` : `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return lang === "hi" ? `${h} घंटे पहले` : `${h} h ago`;
  const d = Math.round(h / 24);
  return lang === "hi" ? `${d} दिन पहले` : `${d} d ago`;
}
