/**
 * Deterministic generator for the SemCache load-test dataset (2,000 English queries).
 *
 * Grounded strictly in `tests/load/data/telecom-kb.md` (21 canonical source_ids).
 *
 * Distribution:
 *   - 1,000 (50%) base queries          (indices 0..999)
 *   -   800 (40%) semantic paraphrases  (indices 1000..1999)
 *   -   200 (10%) hard negatives        (indices 1000..1999)
 *
 * Usage:
 *   node tests/load/scripts/generate-dataset.ts [--seed 20261130] [--out tests/load/data/dataset_2000.jsonl]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

type Category = 'product_inquiry' | 'billing' | 'account_management' | 'technical_support';
type QueryType = 'base' | 'paraphrase' | 'hard_negative';

interface DatasetRecord {
  id: string;
  query: string;
  category: Category;
  intent: string;
  type: QueryType;
  expected_source_id: string;
}

interface BaseIntentSpec {
  intent: string;
  category: Category;
  expected_source_id: string;
  slots: readonly string[];
  baseTemplates: readonly ((slot: string) => string)[];
  paraphraseTemplates: readonly ((slot: string) => string)[];
}

interface HardNegativeSpec {
  intent: string;
  category: Category;
  expected_source_id: string;
  queries: readonly string[];
}

function parseArgs(argv: string[]): { seed: number; kbPath: string; outPath: string } {
  const scriptPath = process.argv[1] ?? '';
  const loadTestsRoot = resolve(dirname(scriptPath), '..');
  let seed = 20261130;
  let kbPath = join(loadTestsRoot, 'data', 'telecom-kb.md');
  let outPath = join(loadTestsRoot, 'data', 'dataset_2000.jsonl');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--seed' && next !== undefined) {
      seed = Number.parseInt(next, 10);
      i += 1;
    } else if (arg === '--kb' && next !== undefined) {
      kbPath = resolve(next);
      i += 1;
    } else if (arg === '--out' && next !== undefined) {
      outPath = resolve(next);
      i += 1;
    }
  }
  if (!Number.isInteger(seed)) {
    throw new Error('--seed must be an integer');
  }
  return { seed, kbPath, outPath };
}

function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = int(0, i);
      [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
    }
    return copy;
  };
  return { shuffle };
}

function parseKbSources(kbPath: string): Map<string, Category> {
  const markdown = readFileSync(kbPath, 'utf8');
  const map = new Map<string, Category>();
  const regex = /<!--\s*source_id:\s*(kb-[a-z0-9-]+)\s*\|\s*category:\s*([a-z_]+)\s*-->/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const sourceId = match[1];
    const category = match[2] as Category;
    if (sourceId) {
      map.set(sourceId, category);
    }
  }
  if (map.size !== 21) {
    throw new Error(`Expected 21 source_ids in ${kbPath}, found ${map.size}`);
  }
  return map;
}

// ---------------------------------------------------------------------------
// 40 Base Intents (25 slots each -> 1,000 base + 800 paraphrases)
// ---------------------------------------------------------------------------
const BASE_INTENTS: readonly BaseIntentSpec[] = [
  {
    intent: 'tariff_plan_price',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-catalog-01',
    slots: [
      'Smart 20GB mobile plan', 'Unlimited Max mobile plan', 'Flex 50GB mobile tariff',
      'Essential 10GB mobile plan', 'Home Fiber 300Mbps plan', 'Home Fiber 1Gbps plan',
      '5G Home Router 200GB plan', 'Starter 5GB prepaid tariff', 'Comfort 30GB postpaid plan',
      'Pro 100GB mobile plan', 'Weekend Unlimited mobile tariff', 'City Fiber 500Mbps plan',
      'Basic 15GB SIM-only plan', 'Max Plus 5G mobile plan', 'Lite 8GB monthly tariff',
      'Home Broadband 100Mbps plan', 'Turbo 80GB mobile tariff', 'Value 25GB postpaid plan',
      'Eco 12GB SIM-only plan', 'Premier 150GB mobile plan', 'Rural 5G Home 150GB plan',
      'Standard 40GB mobile tariff', 'Metro Fiber 250Mbps plan', 'Ultra 120GB mobile plan',
      'Classic 18GB postpaid plan',
    ],
    baseTemplates: [
      (s) => `What is the current monthly price for the ${s}, and does that rate change after a promo?`,
      (s) => `Can you tell me how much the ${s} costs per month including any recurring charges?`,
      (s) => `I want to check the standard monthly subscription price for the ${s}.`,
      (s) => `How much will I pay monthly for the ${s} once any introductory discount ends?`,
      (s) => `Could you break down the recurring monthly fee for the ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Please check the regular monthly cost and post-promo rate of the ${s}.`,
      (s) => `What does the ${s} cost each month after any promotional period finishes?`,
      (s) => `I'd like to know the monthly fee and recurring charges for the ${s}.`,
      (s) => `How much is the ${s} billed per month on a standard cycle?`,
    ],
  },
  {
    intent: 'unlimited_fair_use',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-catalog-01',
    slots: [
      'Unlimited Max plan', 'Unlimited Pro 5G tariff', 'Weekend Unlimited plan',
      'Unlimited Stream mobile plan', 'Unlimited Plus postpaid tariff', 'Unlimited Social plan',
      'Unlimited Data 5G plan', 'Unlimited Core tariff', 'Unlimited Prime mobile plan',
      'Unlimited Travel tariff', 'Unlimited Work mobile plan', 'Unlimited Night tariff',
      'Unlimited Everyday plan', 'Unlimited Connect tariff', 'Unlimited Speed plan',
      'Unlimited Lite mobile tariff', 'Unlimited Comfort plan', 'Unlimited Freedom tariff',
      'Unlimited Go mobile plan', 'Unlimited Boost tariff', 'Unlimited Essential plan',
      'Unlimited Choice tariff', 'Unlimited Power mobile plan', 'Unlimited Edge tariff',
      'Unlimited Smart plan',
    ],
    baseTemplates: [
      (s) => `Does the ${s} have a fair-use speed throttling limit or hotspot restriction?`,
      (s) => `What are the fair-use and tethering terms on the ${s}?`,
      (s) => `On the ${s}, can my data speed be reduced after heavy usage or hotspot sharing?`,
      (s) => `Are there any fair-use caps or mobile hotspot limits on the ${s}?`,
      (s) => `How does speed management work for domestic data and tethering on the ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Can you explain the speed-management policy and hotspot rules for the ${s}?`,
      (s) => `Is tethering restricted or throttled under fair-use rules on the ${s}?`,
      (s) => `What fair-use conditions apply to data speeds and hotspot use on the ${s}?`,
      (s) => `Does the ${s} throttle speeds after a certain threshold or limit hotspot data?`,
    ],
  },
  {
    intent: 'student_discount_check',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-catalog-01',
    slots: [
      'a monthly mobile voice plan', 'an eSIM-only data line', 'home fiber internet',
      'a 5G home router rental', 'a one-time data add-on', 'a youth mobile tariff',
      'a SIM-only 30GB plan', 'a 500Mbps home broadband plan', 'a prepaid starter pack',
      'a postpaid unlimited plan', 'a tablet eSIM data plan', 'a semester broadband bundle',
      'a campus 5G mobile tariff', 'a new customer SIM-only plan', 'a dual-SIM mobile plan',
      'a home Wi-Fi router lease', 'a monthly 20GB tariff', 'a fiber 1Gbps subscription',
      'an annual mobile contract', 'a student data bundle', 'a mobile hotspot tariff',
      'a graduate mobile plan', 'a dorm broadband connection', 'a 40GB postpaid tariff',
      'an eSIM travel starter plan',
    ],
    baseTemplates: [
      (s) => `As a university student, can I get a student discount on ${s}, and what proof is needed?`,
      (s) => `Do you offer a student discount for ${s} and can it be combined with other promos?`,
      (s) => `I am a student—am I eligible for a discount on ${s} and how long does it last?`,
      (s) => `What are the eligibility requirements for a student discount on ${s}?`,
      (s) => `Is there a current student offer available for ${s} for existing or new customers?`,
    ],
    paraphraseTemplates: [
      (s) => `Can students receive a reduced rate on ${s}, and which ID documents qualify?`,
      (s) => `Are university students eligible for special pricing on ${s}?`,
      (s) => `Please check if a student discount applies to ${s} and whether promos stack.`,
      (s) => `How do I verify my student status to get a discount on ${s}?`,
    ],
  },
  {
    intent: 'plan_upgrade',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-switch-01',
    slots: [
      '10GB plan to 50GB plan', '20GB plan to Unlimited Max', '100Mbps fiber to 500Mbps fiber',
      'prepaid starter to postpaid 30GB', 'Basic 15GB to Pro 100GB', '250Mbps home to 1Gbps home',
      'Lite 8GB to Standard 40GB', 'SIM-only 20GB to 5G Max Plus', 'Comfort 30GB to Premier 150GB',
      'Essential 10GB to Turbo 80GB', 'Home 100Mbps to Fiber 300Mbps', 'Flex 50GB to Unlimited Pro',
      'Classic 18GB to Value 25GB', 'Eco 12GB to Comfort 30GB', 'Starter 5GB to Smart 20GB',
      'Value 25GB to Flex 50GB', 'Standard 40GB to Ultra 120GB', 'Fiber 300Mbps to Fiber 1Gbps',
      'Smart 20GB to Standard 40GB', 'Lite 8GB to Basic 15GB', '15GB postpaid to 80GB postpaid',
      'Home 5G 150GB to Home 5G 300GB', '30GB tariff to 100GB tariff', '50GB plan to 150GB plan',
      '500Mbps broadband to 1Gbps broadband',
    ],
    baseTemplates: [
      (s) => `I want to upgrade from my ${s}. When does the new plan take effect?`,
      (s) => `How do I upgrade my ${s} without affecting my remaining device instalment?`,
      (s) => `If I upgrade from ${s} today, will the change apply immediately or next billing cycle?`,
      (s) => `Can I switch up from ${s}, and what happens to my unused data allowance?`,
      (s) => `Please walk me through upgrading from ${s} and checking eligibility.`,
    ],
    paraphraseTemplates: [
      (s) => `When I upgrade my subscription from ${s}, what is the effective date?`,
      (s) => `How does moving up from ${s} work, and does it keep my phone instalment separate?`,
      (s) => `I'd like to move to a higher tier from ${s}; when will the new price start?`,
      (s) => `What steps are needed to upgrade from ${s} and what happens to leftover data?`,
    ],
  },
  {
    intent: 'keep_legacy_price',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-switch-01',
    slots: [
      'legacy 2022 tariff', 'old promotional mobile plan', 'grandfathered family plan',
      'previous youth discount tariff', 'older senior mobile plan', 'legacy 300Mbps fiber plan',
      'old corporate-discount personal plan', 'legacy data-only SIM tariff', '2023 winter promo plan',
      'expired loyalty discount plan', 'old unlimited weekend tariff', 'legacy 25GB postpaid plan',
      'previous student promo tariff', 'older home broadband bundle', 'legacy 15GB mobile plan',
      '2021 starter postpaid plan', 'old 50GB streaming bundle', 'legacy regional mobile plan',
      'previous annual discount plan', 'old 40GB SIM-only tariff', 'legacy 100Mbps home plan',
      'grandfathered 60GB tariff', 'old retention offer plan', 'legacy 10GB voice plan',
      'previous multi-line discount plan',
    ],
    baseTemplates: [
      (s) => `If I switch away from my ${s} to a newer plan, can I keep my old monthly price?`,
      (s) => `Will changing to a new tariff cancel the old rate on my ${s}?`,
      (s) => `Can you guarantee price protection from my ${s} when I migrate to a new plan?`,
      (s) => `I have a ${s}—if I change plans, do I lose my legacy pricing permanently?`,
      (s) => `Is there any way to retain the old rate from my ${s} after switching tariffs?`,
    ],
    paraphraseTemplates: [
      (s) => `Does migrating off my ${s} mean I forfeit my grandfathered monthly rate?`,
      (s) => `Can I carry over the promotional price from my ${s} to a new tariff?`,
      (s) => `If I move to a current plan, will my ${s} discount still be protected?`,
      (s) => `What happens to my old pricing on the ${s} if I switch to a new offer?`,
    ],
  },
  {
    intent: 'buy_extra_data',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-bundles-01',
    slots: [
      'mobile phone 10GB allowance', 'home 5G router data cap', 'smartphone 20GB monthly data',
      'tablet data-only SIM', 'mobile 5GB prepaid bundle', 'home 5G broadband 150GB cap',
      'postpaid 30GB phone plan', 'second eSIM mobile line', 'mobile hotspot 15GB allowance',
      'home LTE router data plan', 'student 12GB mobile plan', 'family primary mobile line',
      'smartphone 40GB tariff', '5G CPE router 200GB plan', 'prepaid 8GB data pack',
      'work phone 25GB mobile plan', 'portable MiFi router SIM', 'teenager 10GB mobile line',
      'monthly 50GB mobile tariff', 'home wireless 100GB router', 'SIM-only 18GB phone plan',
      'tablet 20GB cellular plan', 'mobile 35GB postpaid plan', 'backup 5G home router SIM',
      'smartphone 60GB tariff',
    ],
    baseTemplates: [
      (s) => `I ran out of data on my ${s}. How can I buy a one-time extra data add-on?`,
      (s) => `My ${s} is exhausted for this month—where do I purchase a top-up data pack?`,
      (s) => `Can I add an extra data bundle to my ${s}, and does it auto-renew next month?`,
      (s) => `How do I check eligible one-time data add-ons for my ${s} in the app?`,
      (s) => `What should I check before buying extra data for my ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `My ${s} just hit 0 MB; how do I purchase a one-off data booster?`,
      (s) => `Where can I buy an additional data pack for my ${s}, and is it recurring?`,
      (s) => `I used up all data on my ${s}—how do I get an extra data add-on?`,
      (s) => `Can I top up data on my ${s} for this cycle without changing my whole plan?`,
    ],
  },
  {
    intent: 'family_data_sharing',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-bundles-01',
    slots: [
      'my spouse’s mobile line', 'my child’s phone number', 'two teenage children’s lines',
      'my parents’ mobile numbers', 'three family member SIMs', 'my partner’s eSIM line',
      'a child’s smartwatch and phone', 'four household mobile lines', 'my daughter’s prepaid number',
      'my son’s postpaid SIM', 'an elderly parent’s basic line', 'two additional family lines',
      'my wife’s 5G mobile number', 'my husband’s smartphone line', 'a family tablet and phone',
      'five household numbers', 'my sibling’s mobile line', 'a child’s first phone number',
      'my spouse’s tablet SIM', 'three household smartphones', 'my college-aged child’s line',
      'two kids’ mobile numbers', 'my partner’s physical SIM', 'our family’s backup phone',
      'my mom’s mobile number',
    ],
    baseTemplates: [
      (s) => `Can I share my monthly mobile data allowance with ${s} under a family plan?`,
      (s) => `How do I add ${s} to my account to share data and manage parental controls?`,
      (s) => `Does my plan support multi-line family data sharing with ${s}?`,
      (s) => `If I share data with ${s}, who controls usage and do both lines need the same account?`,
      (s) => `Are there extra fees or limits for sharing my data pool with ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Is it possible to pool my mobile data with ${s} on a single family account?`,
      (s) => `How can I link ${s} to share my data allowance and set usage controls?`,
      (s) => `What are the requirements to share data with ${s} under family sharing?`,
      (s) => `Can ${s} use data from my plan, and who manages the shared limit?`,
    ],
  },
  {
    intent: 'streaming_benefits',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-bundles-01',
    slots: [
      'Netflix Standard', 'Spotify Premium', 'Apple Music', 'YouTube Premium', 'Disney+',
      'HBO Max', 'Megogo Optimal', 'Netflix Basic', 'Spotify Duo', 'Apple TV+',
      'YouTube Music', 'Megogo Maximum', 'Disney+ Standard', 'Max Ad-Free', 'Netflix 4K',
      'Apple One bundle', 'Spotify Family', 'YouTube Premium Lite', 'Megogo Sport', 'HBO Max Standard',
      'Netflix Mobile', 'Disney+ Annual', 'Apple Music Student', 'YouTube Family', 'Megogo Light',
    ],
    baseTemplates: [
      (s) => `Does my mobile plan include ${s}, and how long does the included benefit last?`,
      (s) => `How do I activate the ${s} partner benefit on my plan, and what happens when it ends?`,
      (s) => `Is ${s} permanently free with my tariff or only for a promotional period?`,
      (s) => `Do I need a separate ${s} account to claim the streaming perk on my plan?`,
      (s) => `Can you check if ${s} is included in my current mobile subscription?`,
    ],
    paraphraseTemplates: [
      (s) => `Is a ${s} subscription bundled with my plan, and do I have to activate it myself?`,
      (s) => `What happens after the complimentary ${s} period expires on my tariff?`,
      (s) => `How can I verify whether ${s} is part of my plan’s entertainment perks?`,
      (s) => `Does my tariff cover ${s} at no extra cost, and for how many months?`,
    ],
  },
  {
    intent: 'duplicate_charge_refund',
    category: 'billing',
    expected_source_id: 'kb-billing-disputes-01',
    slots: [
      'monthly subscription fee', 'postpaid invoice payment', 'prepaid balance top-up',
      'data add-on purchase', 'roaming pack charge', 'router rental fee',
      'automatic card debit', 'eSIM activation payment', 'home fiber monthly bill',
      'family plan renewal charge', 'international call bundle', 'mobile plan auto-renewal',
      'one-time connection payment', 'online portal invoice payment', 'bank-app bill payment',
      'Apple Pay bill settlement', 'Google Pay top-up', 'annual plan instalment',
      'device insurance add-on', '5G booster pack charge', 'holiday roaming pass',
      'overdue invoice payment', 'prepaid 30-day renewal', 'streaming bundle add-on',
      'extra 10GB data pack',
    ],
    baseTemplates: [
      (s) => `I was charged twice for my ${s} this month. How do I request a refund?`,
      (s) => `My bank statement shows two identical charges for a ${s}—can you reverse one?`,
      (s) => `I accidentally submitted a duplicate payment for my ${s}; how long does a refund take?`,
      (s) => `Why are there two completed transactions for my ${s} on the same billing period?`,
      (s) => `Please help me investigate a duplicate ${s} on my account and start a refund.`,
    ],
    paraphraseTemplates: [
      (s) => `Two identical debits appeared for my ${s}; how can I get the extra charge refunded?`,
      (s) => `I see a double charge for my ${s}—can we check if one is pending or completed?`,
      (s) => `How do I dispute and refund a duplicate ${s} transaction on my bill?`,
      (s) => `My card was billed twice for the same ${s}; what is the refund review process?`,
    ],
  },
  {
    intent: 'unfamiliar_charge_breakdown',
    category: 'billing',
    expected_source_id: 'kb-billing-disputes-01',
    slots: [
      'a 15-unit one-time activation fee', 'an unrecognized recurring charge', 'an unexpected roaming deduction',
      'a third-party premium SMS charge', 'a balance deduction on prepaid', 'a connection fee on my first bill',
      'an unfamiliar content subscription', 'a mysterious line-item fee', 'an extra service charge',
      'a sudden drop in prepaid credit', 'an unknown add-on fee', 'a SIM replacement fee I did not expect',
      'a prorated plan-change charge', 'an undisclosed administrative fee', 'a late-night usage deduction',
      'an international SMS charge', 'a value-added service fee', 'a number-change charge',
      'a paper-statement fee', 'an unfamiliar partner-service debit', 'a router shipping fee',
      'a reconnection charge', 'a short-code messaging fee', 'a carrier billing charge',
      'an unexplained monthly surcharge',
    ],
    baseTemplates: [
      (s) => `I noticed ${s} on my itemized bill. Can you explain what it is for?`,
      (s) => `Why is there ${s} on my account transaction history? I don’t recognize it.`,
      (s) => `Can you break down ${s} on my latest statement and check if it’s valid?`,
      (s) => `I was never told about ${s}—how do I open a billing investigation for it?`,
      (s) => `Please check my account ledger for ${s} and tell me which service triggered it.`,
    ],
    paraphraseTemplates: [
      (s) => `What caused ${s} to appear on my monthly billing statement?`,
      (s) => `I don't recognize ${s} in my transaction history; can someone review it?`,
      (s) => `Could you inspect ${s} on my bill and confirm whether it was authorized?`,
      (s) => `How do I dispute ${s} if it wasn't disclosed when I signed up?`,
    ],
  },
  {
    intent: 'autopay_disable',
    category: 'billing',
    expected_source_id: 'kb-billing-autopay-01',
    slots: [
      'my personal mobile postpaid line', 'my home fiber internet account', 'my prepaid auto-recharge',
      'my family primary mobile account', 'my 5G home router subscription', 'my secondary SIM line',
      'my corporate mobile account', 'my monthly broadband bill', 'my tablet data-only plan',
      'my dual-SIM postpaid line', 'my student mobile plan', 'my partner’s mobile bill',
      'my weekend home internet', 'my SIM-only monthly tariff', 'my bundled mobile and fiber bill',
      'my prepaid 4-week auto-renewal', 'my youth mobile subscription', 'my backup broadband line',
      'my unlimited 5G phone plan', 'my apartment fiber connection', 'my monthly voice and data plan',
      'my senior mobile tariff', 'my home LTE broadband', 'my postpaid 50GB plan',
      'my child’s mobile line',
    ],
    baseTemplates: [
      (s) => `How do I turn off automatic payments for ${s} before the next scheduled debit?`,
      (s) => `I want to disable autopay on ${s} so I can pay manually each month.`,
      (s) => `Where in the app can I cancel recurring card billing for ${s}?`,
      (s) => `Please guide me on turning off automatic bill pay for ${s}.`,
      (s) => `How do I stop automatic monthly card charges on ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Can you show me how to switch off autopay for ${s}?`,
      (s) => `I'd like to deactivate automatic card debits on ${s} before the next bill.`,
      (s) => `How can I cancel automatic billing on ${s} and switch to manual payment?`,
      (s) => `Where do I go to disable auto-pay settings for ${s}?`,
    ],
  },
  {
    intent: 'payment_app_error',
    category: 'billing',
    expected_source_id: 'kb-billing-autopay-01',
    slots: [
      'ERR_PAY_402', 'TXN_DECLINED_09', 'GATEWAY_TIMEOUT_504', 'CARD_3DS_FAILED',
      'PAY_AUTH_112', 'INV_LOCKED_22', 'WALLET_ERR_88', 'PROC_RETRY_07',
      'BANK_REJECT_51', 'TOKEN_EXPIRED_19', 'CVV_MISMATCH_04', 'MERCHANT_ERR_301',
      'SEPA_PENDING_14', 'APPLEPAY_ERR_63', 'GPAY_FAIL_77', 'LIMIT_EXCEEDED_55',
      'FRAUD_BLOCK_91', 'ISSUER_DOWN_503', 'SESSION_LOST_41', 'CURRENCY_ERR_12',
      'REF_CONFLICT_29', 'CARD_EXPIRED_08', 'NETWORK_DROP_16', 'OTP_TIMEOUT_33',
      'BILLING_SYNC_44',
    ],
    baseTemplates: [
      (s) => `My bill payment in the app failed with error code ${s}. Should I try paying again?`,
      (s) => `I got payment error ${s} while paying my invoice, and my bank shows a pending charge.`,
      (s) => `The app displayed ${s} when I tried to top up. What should I check before retrying?`,
      (s) => `How do I resolve payment error ${s} without getting double-charged?`,
      (s) => `Can you look up what error ${s} means and check if my invoice is still unpaid?`,
    ],
    paraphraseTemplates: [
      (s) => `Payment failed with ${s} in the app—should I wait or retry my card?`,
      (s) => `I saw code ${s} during checkout; how do I check if the transaction went through?`,
      (s) => `What steps should I take after getting payment error ${s} on my bill?`,
      (s) => `The payment screen showed ${s}; can you verify my invoice status before I pay again?`,
    ],
  },
  {
    intent: 'payment_methods_and_fees',
    category: 'billing',
    expected_source_id: 'kb-billing-statements-01',
    slots: [
      'Apple Pay', 'Google Pay', 'a Visa debit card', 'a Mastercard credit card',
      'direct bank transfer', 'an online payment wallet', 'a third-party payment kiosk',
      'an international bank card', 'instant IBAN transfer', 'a corporate credit card',
      'a prepaid virtual card', 'my banking app’s bill-pay', 'PayPal', 'a Maestro debit card',
      'Revolut card', 'Wise multi-currency card', 'a local postal payment point',
      'SEPA direct transfer', 'a commercial bank portal', 'a contactless mobile wallet',
      'an American Express card', 'a foreign-issued Visa', 'cash at a partner store',
      'an automated phone payment', 'a QR-code bank payment',
    ],
    baseTemplates: [
      (s) => `Can I pay my monthly telecom invoice using ${s}, and is there a processing fee?`,
      (s) => `Is ${s} an accepted payment method for postpaid bills without extra commission?`,
      (s) => `How can I confirm my payment was credited if I pay my bill via ${s}?`,
      (s) => `Does paying my invoice through ${s} carry any third-party fee?`,
      (s) => `Are all account types eligible to pay using ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Do you accept ${s} for invoice payments, and are any fees charged?`,
      (s) => `Can I settle my bill with ${s} commission-free, and how do I verify credit?`,
      (s) => `Is ${s} supported for my account’s bill payment without processor surcharges?`,
      (s) => `If I pay my telecom bill using ${s}, how soon is it reflected and does it cost extra?`,
    ],
  },
  {
    intent: 'postpaid_due_date',
    category: 'billing',
    expected_source_id: 'kb-billing-statements-01',
    slots: [
      'personal postpaid mobile plan', 'home fiber 500Mbps bill', 'family multi-line invoice',
      '5G home router postpaid account', 'monthly SIM-only contract', 'bundled mobile and broadband bill',
      'business small-office invoice', 'postpaid 100GB mobile bill', 'unlimited Max monthly invoice',
      'tablet postpaid data plan', 'quarterly corporate statement', 'monthly voice and data bill',
      'second-line postpaid invoice', 'home broadband 1Gbps bill', 'postpaid student tariff',
      'monthly router-rental invoice', 'senior postpaid mobile bill', 'dual-SIM postpaid account',
      'unlimited Pro monthly bill', 'apartment fiber postpaid bill', 'postpaid 40GB mobile plan',
      'standard monthly telecom bill', 'postpaid 20GB phone plan', 'home LTE postpaid bill',
      'youth postpaid subscription',
    ],
    baseTemplates: [
      (s) => `What is the payment due date for my ${s}, and what happens if a payment is late?`,
      (s) => `Where can I check the exact due date and late-payment rules for my ${s}?`,
      (s) => `If I miss the due date on my ${s} by a few days, will service be suspended?`,
      (s) => `Are there late fees or restrictions if my ${s} is paid after the deadline?`,
      (s) => `How do I find out when my ${s} is due this billing cycle?`,
    ],
    paraphraseTemplates: [
      (s) => `When is my ${s} due, and what penalties apply for late payment?`,
      (s) => `Could you check the payment deadline and suspension policy for my ${s}?`,
      (s) => `What are the consequences of paying my ${s} past the invoice due date?`,
      (s) => `Where do I view the exact due date on my ${s}?`,
    ],
  },
  {
    intent: 'contract_cancel',
    category: 'account_management',
    expected_source_id: 'kb-contract-cancel-01',
    slots: [
      'my mobile postpaid contract', 'my home fiber internet service', 'my bundled mobile and home plan',
      'my 5G home router subscription', 'my secondary postpaid SIM', 'my 24-month mobile agreement',
      'my apartment broadband contract', 'my tablet postpaid data contract', 'my family plan primary contract',
      'my 12-month SIM-only contract', 'my home DSL internet line', 'my unlimited postpaid plan',
      'my office fiber contract', 'my student postpaid agreement', 'my 5G CPE router contract',
      'my spouse’s postpaid line under my name', 'my legacy postpaid voice plan', 'my home Wi-Fi contract',
      'my 50GB postpaid subscription', 'my seasonal broadband contract', 'my data-only SIM contract',
      'my mobile voice and data plan', 'my home 300Mbps fiber line', 'my 1Gbps broadband agreement',
      'my postpaid 30GB contract',
    ],
    baseTemplates: [
      (s) => `I want to permanently cancel ${s}. What is the process and when does service end?`,
      (s) => `How do I submit a cancellation request for ${s} and check minimum term obligations?`,
      (s) => `What steps are required to terminate ${s} and settle any remaining balance?`,
      (s) => `Can I cancel ${s} online, and will a final bill be issued afterward?`,
      (s) => `Please explain what I need to do to permanently disconnect ${s}.`,
    ],
    paraphraseTemplates: [
      (s) => `How can I permanently terminate ${s}, and on what date will it be disconnected?`,
      (s) => `What is the official procedure to cancel ${s} and check for open obligations?`,
      (s) => `I'd like to end ${s} permanently—how do I submit the termination request?`,
      (s) => `Before cancelling ${s}, how do I check my commitment period and final billing?`,
    ],
  },
  {
    intent: 'contract_ownership_transfer',
    category: 'account_management',
    expected_source_id: 'kb-contract-cancel-01',
    slots: [
      'my spouse', 'my adult child', 'my parent', 'my former partner',
      'a former employee', 'my sibling', 'my roommate', 'my business partner',
      'my daughter', 'my son', 'my husband', 'my wife',
      'a family member', 'a colleague', 'my aunt', 'my uncle',
      'a new tenant at my address', 'my cousin', 'our company’s new admin', 'my mother',
      'my father', 'my brother', 'my sister', 'a relative',
      'my fiancée',
    ],
    baseTemplates: [
      (s) => `How do I transfer ownership of my mobile contract to ${s}?`,
      (s) => `I pay the bills on a line registered to ${s}—can I transfer the contract into my name?`,
      (s) => `What identity checks and documents are needed to transfer a contract to ${s}?`,
      (s) => `Can I reassign my home internet or mobile agreement to ${s} if they are available?`,
      (s) => `What is the ownership-transfer process for moving my plan to ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Can I change the registered account holder on my contract to ${s}?`,
      (s) => `What verification is required to move a mobile contract into ${s}’s name?`,
      (s) => `How does a contract ownership transfer to ${s} work?`,
      (s) => `I have the SIM card, and I want to transfer the account from ${s} to myself—what’s needed?`,
    ],
  },
  {
    intent: 'sales_promise_dispute',
    category: 'account_management',
    expected_source_id: 'kb-contract-cancel-01',
    slots: [
      'three free months of service', 'a 50% discount for 12 months', 'free router rental',
      'no activation fee', 'free Netflix for a year', 'penalty-free cancellation anytime',
      'double mobile data for life', 'free EU roaming pack', 'a waived early-termination fee',
      'a free second SIM line', 'free 1Gbps speed upgrade', 'a 6-month promotional rate',
      'free installation by a technician', 'unlimited hotspot included', 'a loyalty cashback credit',
      'free international calling minutes', 'a waived SIM replacement fee', 'discounted family add-on lines',
      'free Spotify Premium for 6 months', 'price lock for 24 months', 'a free 5G modem',
      'zero roaming fees in Switzerland', 'free static IP address', 'a complimentary data booster',
      'free caller ID and voicemail',
    ],
    baseTemplates: [
      (s) => `A sales rep promised me ${s}, but it is missing from my signed contract. What can I do?`,
      (s) => `The kiosk agent offered ${s} when I signed up, yet my agreement doesn't show it.`,
      (s) => `How do I dispute a missing sales promise for ${s} that isn't in my contract?`,
      (s) => `I have a receipt from a store rep promising ${s}—how can this be reviewed?`,
      (s) => `Can you escalate a contract-disclosure dispute because ${s} was promised verbally?`,
    ],
    paraphraseTemplates: [
      (s) => `My written contract omits ${s} that a representative promised at signup—how do I report this?`,
      (s) => `A store salesperson told me I'd get ${s}, but it’s not on my agreement.`,
      (s) => `How do I open a review for an unfulfilled sales promise regarding ${s}?`,
      (s) => `What details do you need to investigate a missing ${s} promo from my signup?`,
    ],
  },
  {
    intent: 'number_portability',
    category: 'account_management',
    expected_source_id: 'kb-contract-portout-01',
    slots: [
      'my postpaid mobile number', 'my prepaid phone number', 'my primary personal number',
      'my dual-SIM secondary number', 'my student mobile number', 'my family plan child number',
      'my SIM-only contract number', 'my eSIM mobile number', 'my business mobile number',
      'my long-time personal number', 'my work-contact mobile number', 'my 5G postpaid number',
      'my starter prepaid number', 'my legacy tariff number', 'my spouse’s mobile number',
      'my youth plan number', 'my senior tariff number', 'my unlimited plan number',
      'my tourist prepaid number', 'my backup phone number', 'my main voice and SMS number',
      'my recently activated number', 'my 40GB plan number', 'my 20GB postpaid number',
      'my regional mobile number',
    ],
    baseTemplates: [
      (s) => `I want to keep ${s} when moving to another operator. Should I cancel it first?`,
      (s) => `How does mobile number portability work for ${s}, and what eligibility checks apply?`,
      (s) => `My port-out request for ${s} was rejected with an MNP code—how do we resolve it?`,
      (s) => `What is the process to port ${s} to a new provider without losing the number?`,
      (s) => `Does porting ${s} on prepaid follow the same steps as a postpaid contract?`,
    ],
    paraphraseTemplates: [
      (s) => `Can I transfer ${s} to another carrier without cancelling my service beforehand?`,
      (s) => `How do I port ${s} to a different network, and what if the MNP request is rejected?`,
      (s) => `What checks are needed before porting ${s} out to another mobile provider?`,
      (s) => `I'm switching carriers and want to keep ${s}; what is the portability workflow?`,
    ],
  },
  {
    intent: 'early_termination_device',
    category: 'account_management',
    expected_source_id: 'kb-contract-portout-01',
    slots: [
      'an iPhone 16 on 24-month instalments', 'a Samsung Galaxy S24 financed over 24 months',
      'a Pixel 9 on monthly device payments', 'a 5G router on equipment instalments',
      'a Galaxy A55 on a 12-month payment plan', 'an iPhone 15 Pro with 8 months left',
      'a Xiaomi 14 on device financing', 'an iPad Cellular on monthly instalments',
      'a financed Android handset with 10 months left', 'a flagship phone with remaining balance',
      'a 24-month handset bundle', 'a financed smartwatch and phone', 'a laptop eSIM device on instalments',
      'a subsidized 5G smartphone', 'a phone on a 36-month payment plan', 'a mid-range phone on instalments',
      'a router hardware instalment plan', 'a dual-SIM phone financed via billing',
      'a handset with 6 instalments remaining', 'a tablet financed on my mobile bill',
      'a new smartphone with 18 months left', 'a business handset on instalments',
      'a bundled phone and tariff contract', 'a financed 5G CPE unit', 'a smartphone on monthly credit',
    ],
    baseTemplates: [
      (s) => `If I end my contract early while paying for ${s}, what happens to the device balance?`,
      (s) => `Does moving abroad waive early-termination fees if I still owe on ${s}?`,
      (s) => `Are early-termination charges separate from my remaining balance on ${s}?`,
      (s) => `I want to cancel mid-term with ${s}—how do I check both fees before cancelling?`,
      (s) => `Will cancelling my mobile service automatically close my instalment plan for ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Do I still have to pay off ${s} if I terminate my mobile contract early?`,
      (s) => `How are early-exit fees and the remaining ${s} balance calculated when cancelling?`,
      (s) => `If I relocate overseas, are early-termination charges waived on ${s}?`,
      (s) => `Does ending my service plan cancel the separate financing for ${s}?`,
    ],
  },
  {
    intent: 'final_bill_after_cancel',
    category: 'account_management',
    expected_source_id: 'kb-contract-suspension-01',
    slots: [
      'cancelling my mobile postpaid line', 'porting my number to another carrier',
      'disconnecting my home fiber internet', 'returning my rented Wi-Fi router',
      'ending my bundled TV and internet plan', 'closing my 5G home router contract',
      'terminating my 12-month SIM-only plan', 'porting out my family primary number',
      'disconnecting my apartment broadband', 'returning my fiber ONT and router',
      'closing a deceased relative’s mobile account', 'ending my student postpaid contract',
      'cancelling my secondary data SIM', 'completing a number port-out',
      'terminating my business internet line', 'returning leased 5G CPE hardware',
      'closing my unlimited postpaid plan', 'disconnecting home DSL service',
      'cancelling a 24-month mobile contract', 'porting out my main phone number',
      'ending my seasonal broadband service', 'returning rented mesh Wi-Fi pods',
      'closing my 50GB postpaid account', 'disconnecting my office fiber line',
      'terminating my tablet cellular plan',
    ],
    baseTemplates: [
      (s) => `What will be included on my final bill after ${s}?`,
      (s) => `When can I check my final statement after ${s}, and how are equipment returns handled?`,
      (s) => `Will my final invoice after ${s} include prorated usage and rental adjustments?`,
      (s) => `How do I verify my exact final balance once ${s} is completed?`,
      (s) => `After ${s}, does returning rented equipment update the final bill automatically?`,
    ],
    paraphraseTemplates: [
      (s) => `What charges appear on the closing invoice following ${s}?`,
      (s) => `When is the final balance finalized after ${s} and equipment return?`,
      (s) => `Can you explain what makes up the final statement after ${s}?`,
      (s) => `How do I check my final bill once ${s} has finished processing?`,
    ],
  },
  {
    intent: 'physical_sim_activate',
    category: 'account_management',
    expected_source_id: 'kb-sim-replacement-01',
    slots: [
      'a brand-new voice and data SIM', 'a data-only SIM for my home 5G router',
      'a replacement SIM keeping my old number', 'a visitor tourist SIM card',
      'a new prepaid starter SIM pack', 'a corporate employee physical SIM',
      'a data-only SIM for my iPad', 'a new SIM with a foreign passport',
      'a replacement nano-SIM for my phone', 'a tracker device data SIM',
      'a new postpaid physical SIM', 'a dual-SIM secondary voice SIM',
      'a MiFi portable hotspot SIM', 'a replacement SIM delivered by courier',
      'a car-modem data-only SIM', 'a new family-plan child SIM',
      'a replacement SIM picked up in store', 'a student starter SIM card',
      'a security-camera 4G SIM', 'a new SIM for an unlocked Android phone',
      'a backup voice SIM card', 'a retail-store purchased prepaid SIM',
      'a replacement SIM after changing sizes', 'a tablet LTE data SIM',
      'a new postpaid SIM for an iPhone',
    ],
    baseTemplates: [
      (s) => `How do I activate ${s} that I just received, and what ID checks are required?`,
      (s) => `I purchased ${s}—what is the activation flow and does it differ for data-only or visitor SIMs?`,
      (s) => `Can you guide me through activating ${s} right now?`,
      (s) => `What registration steps do I need to complete before ${s} starts working?`,
      (s) => `Why isn't ${s} connecting yet? What activation steps should I follow?`,
    ],
    paraphraseTemplates: [
      (s) => `What is the procedure to register and activate ${s}?`,
      (s) => `I just inserted ${s}—how do I complete the activation and identity check?`,
      (s) => `How do I get ${s} activated on my account?`,
      (s) => `What documents or steps are needed to activate ${s}?`,
    ],
  },
  {
    intent: 'memorable_number_select',
    category: 'account_management',
    expected_source_id: 'kb-sim-replacement-01',
    slots: [
      'ending in 7777', 'ending in 0000', 'ending in 1234', 'ending in 8888',
      'ending in 2026', 'ending in 5555', 'ending in 9999', 'ending in 1111',
      'ending in 4444', 'ending in 2222', 'ending in 3333', 'ending in 6666',
      'ending in 0077', 'ending in 1010', 'ending in 2424', 'ending in 4242',
      'ending in 5050', 'ending in 8080', 'ending in 9090', 'ending in 1313',
      'ending in 3000', 'ending in 7070', 'ending in 4567', 'ending in 9876',
      'ending in 0101',
    ],
    baseTemplates: [
      (s) => `Can I choose a new mobile number ${s} when activating my SIM?`,
      (s) => `How do I check if a specific phone number ${s} is available in your inventory?`,
      (s) => `Do you allow selecting a memorable number ${s}, and what rules apply?`,
      (s) => `I'd like a custom phone number ${s}—can you reserve it for me?`,
      (s) => `Is it possible to pick a suffix ${s} for a new mobile line?`,
    ],
    paraphraseTemplates: [
      (s) => `Can I request a vanity phone number ${s} from available inventory?`,
      (s) => `How can I see if a mobile number ${s} is free to choose?`,
      (s) => `Are custom number suffixes like ${s} supported on new activations?`,
      (s) => `I want a memorable number ${s}; how does number selection work?`,
    ],
  },
  {
    intent: 'esim_new_activate',
    category: 'account_management',
    expected_source_id: 'kb-esim-activation-01',
    slots: [
      'iPhone 16 Pro', 'iPhone 15', 'Samsung Galaxy S24', 'Google Pixel 9',
      'iPhone 14 Pro', 'Samsung Galaxy Z Flip 6', 'Google Pixel 8 Pro', 'iPhone 15 Plus',
      'Samsung Galaxy S23', 'iPhone 13', 'Xiaomi 14 Pro', 'OnePlus 12',
      'iPhone 16', 'Samsung Galaxy S24 Ultra', 'Google Pixel 9 Pro', 'iPhone 14',
      'Samsung Galaxy Z Fold 6', 'Motorola Razr 50 Ultra', 'iPhone SE (3rd gen)', 'Sony Xperia 1 VI',
      'iPad Pro M4', 'Samsung Galaxy S23 Ultra', 'Google Pixel 8a', 'iPhone 15 Pro Max',
      'OnePlus 13',
    ],
    baseTemplates: [
      (s) => `How do I activate a new eSIM on my ${s}, and is the QR code single-use?`,
      (s) => `I want to install an eSIM profile on a ${s}. What are the compatibility and setup steps?`,
      (s) => `Can you walk me through downloading and enabling an eSIM on my ${s}?`,
      (s) => `Where do I get my eSIM activation QR code for a ${s}, and should I keep it private?`,
      (s) => `What do I need before installing an eSIM on my ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `How can I set up and activate an eSIM on my ${s}?`,
      (s) => `What is the step-by-step flow to install an eSIM profile on a ${s}?`,
      (s) => `Is my ${s} compatible with eSIM, and how do I obtain the QR code securely?`,
      (s) => `Please guide me through enabling mobile data and calls on a new eSIM for ${s}.`,
    ],
  },
  {
    intent: 'esim_install_error',
    category: 'account_management',
    expected_source_id: 'kb-esim-activation-01',
    slots: [
      'SM-DP+ server unreachable', 'ineligible EID', 'expired activation code',
      'activation limit reached', 'confirmation code required', 'generic profile-download failure',
      'unable to complete cellular plan change', 'invalid QR code format', 'eSIM profile already in use',
      'carrier provisioning timeout', 'PDP authentication failure during eSIM install',
      'cannot add cellular plan from this carrier', 'EID not recognized by provisioning',
      'download interrupted due to network drop', 'single-use QR already redeemed',
      'OS version incompatible with eSIM profile', 'profile stuck on activating',
      'SM-DP+ address connection refused', 'invalid confirmation PIN for eSIM',
      'cellular plan cannot be added right now', 'provisioning record not found',
      'eSIM download error code 1001', 'device locked to another carrier',
      'profile installation failed after reboot', 'maximum eSIM profiles exceeded on handset',
    ],
    baseTemplates: [
      (s) => `My eSIM installation failed with "${s}". Should I scan the QR code again?`,
      (s) => `I am seeing the eSIM error "${s}" on my phone—what details do you need to troubleshoot?`,
      (s) => `Why did my eSIM setup stop with "${s}", and how do we fix provisioning?`,
      (s) => `I got "${s}" while downloading my eSIM profile. Could the single-use code be locked?`,
      (s) => `How do I resolve the eSIM error "${s}" without invalidating my activation?`,
    ],
    paraphraseTemplates: [
      (s) => `Installing my eSIM gave the error "${s}"; should I avoid retrying the QR code?`,
      (s) => `My phone shows "${s}" during eSIM download—what information should I provide?`,
      (s) => `Can you help troubleshoot the eSIM provisioning error "${s}"?`,
      (s) => `I encountered "${s}" when adding my eSIM; how do I get it provisioned?`,
    ],
  },
  {
    intent: 'lost_stolen_phone',
    category: 'account_management',
    expected_source_id: 'kb-sim-security-01',
    slots: [
      'on a train', 'at the airport', 'in a taxi', 'at a coffee shop',
      'during a concert', 'in a shopping mall', 'at a hotel', 'on the subway',
      'at the gym', 'in a restaurant', 'at a bus station', 'while traveling abroad',
      'in a park', 'at a university campus', 'in a rideshare car', 'at a bar',
      'on a ferry', 'at a stadium', 'in a hospital waiting room', 'at a conference',
      'outside my office', 'at a grocery store', 'in a library', 'at a museum',
      'in a parking garage',
    ],
    baseTemplates: [
      (s) => `My phone was stolen ${s}! How do I immediately block my SIM and secure my account?`,
      (s) => `I lost my phone ${s}—can you suspend my line and tell me how to get a replacement SIM?`,
      (s) => `Help, my handset went missing ${s}. Is blocking the SIM the same as IMEI device blocking?`,
      (s) => `What urgent steps should I take after losing my phone ${s} to protect banking apps?`,
      (s) => `I need to block my mobile number right away because my phone was stolen ${s}.`,
    ],
    paraphraseTemplates: [
      (s) => `Someone took my phone ${s}; how do I lock my SIM line and protect my accounts?`,
      (s) => `I misplaced my smartphone ${s}—how do I request immediate SIM blocking and a reissue?`,
      (s) => `My device was lost ${s}; please explain SIM blocking versus IMEI handset locking.`,
      (s) => `Urgent: my phone was stolen ${s}, how do I secure my mobile number right now?`,
    ],
  },
  {
    intent: 'puk_locked_sim',
    category: 'account_management',
    expected_source_id: 'kb-sim-security-01',
    slots: [
      'after three wrong PIN attempts', 'after restarting my iPhone', 'on my Samsung Galaxy',
      'on my backup Nokia phone', 'after my child typed random PINs', 'on my 5G router SIM',
      'after switching the SIM to another phone', 'on my work handset', 'after a software update',
      'on my Pixel phone', 'after entering an old PIN', 'on my tablet LTE SIM',
      'when unlocking my SIM card', 'after forgetting my custom PIN', 'on a newly replaced SIM',
      'after two failed attempts earlier', 'on my dual-SIM second slot', 'when booting my Android phone',
      'after mistyping the PIN in the dark', 'on my elderly parent’s phone', 'on my Xiaomi handset',
      'after resetting network settings', 'on my prepaid SIM card', 'on my postpaid physical SIM',
      'when turning off airplane mode',
    ],
    baseTemplates: [
      (s) => `My SIM is asking for a PUK code ${s}. Where can I safely retrieve my PUK?`,
      (s) => `I locked my SIM ${s} and it wants a PUK—should I send you my PUK or keep guessing?`,
      (s) => `How many PUK attempts do I have ${s} before the SIM is permanently disabled?`,
      (s) => `My phone says SIM locked (PUK required) ${s}. How do I unlock it safely?`,
      (s) => `Where do I find my PUK code ${s} through the authenticated account process?`,
    ],
    paraphraseTemplates: [
      (s) => `My SIM asks for a PUK ${s}; how do I look it up securely without locking it permanently?`,
      (s) => `I got a PUK prompt ${s}—can I recover the code in the authenticated portal?`,
      (s) => `What happens if I guess the PUK code ${s}, and where is the official PUK stored?`,
      (s) => `Please tell me how to unlock a PUK-locked SIM ${s} without sharing sensitive codes.`,
    ],
  },
  {
    intent: 'mobile_apn_settings',
    category: 'technical_support',
    expected_source_id: 'kb-tech-apn-01',
    slots: [
      'an unlocked Android phone', 'an iPhone after a carrier reset', 'a home 5G CPE router',
      'a data-only tablet SIM', 'a portable MiFi hotspot', 'MMS picture messaging on Android',
      'a dual-SIM Xiaomi handset', 'a Samsung Galaxy after OS update', 'a Google Pixel 9',
      'a rugged industrial 4G modem', 'a car infotainment data SIM', 'a GPS tracker data SIM',
      'a Sony Xperia handset', 'a OnePlus smartphone', 'a newly inserted prepaid SIM',
      'a cellular-enabled laptop', 'an LTE backup router', 'a Motorola Android phone',
      'an iPad Cellular', 'a replacement postpaid SIM', 'an eSIM on Android',
      'a security camera 4G SIM', 'a travel router with data SIM', 'a Huawei 4G router',
      'a Poco smartphone',
    ],
    baseTemplates: [
      (s) => `What are the current approved APN settings for ${s}?`,
      (s) => `My mobile data doesn't connect on ${s}—where do I get the exact APN profile?`,
      (s) => `Can I use the same APN configuration for ${s} as for MMS or a regular phone?`,
      (s) => `I reset network settings on ${s} and need the official APN values.`,
      (s) => `How do I find the right APN name and protocol for ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Where can I obtain the official APN configuration for ${s}?`,
      (s) => `Are APN settings for ${s} interchangeable with other devices, or do I need a specific profile?`,
      (s) => `Please point me to the approved APN setup reference for ${s}.`,
      (s) => `My ${s} has no data after a SIM swap—how do I get the correct APN parameters?`,
    ],
  },
  {
    intent: 'device_no_5g',
    category: 'technical_support',
    expected_source_id: 'kb-tech-apn-01',
    slots: [
      'iPhone 15', 'Samsung Galaxy S24', 'Google Pixel 8', 'Xiaomi 14',
      'OnePlus 12', 'iPhone 14', 'Samsung Galaxy A55', 'Motorola Edge 50',
      'Sony Xperia 5 V', 'Nothing Phone (2)', 'iPhone 16', 'Samsung Galaxy Z Fold 5',
      'Google Pixel 9', 'Realme GT 6', 'Oppo Find X7', 'Vivo X100',
      'iPhone 13 Pro', 'Samsung Galaxy S23 FE', 'Honor Magic 6', 'Asus Zenfone 11',
      'Nokia XR21', 'Poco F6 Pro', 'iPhone 15 Pro', 'Samsung Galaxy A35',
      'Google Pixel 7a',
    ],
    baseTemplates: [
      (s) => `My ${s} only gets 4G while other phones nearby connect to 5G. What should I check?`,
      (s) => `Why won't my ${s} connect to 5G even though I'm in a 5G area?`,
      (s) => `Could a regional variant or dual-SIM setting stop my ${s} from using 5G?`,
      (s) => `How do I verify if my ${s}, SIM, and plan are all provisioned for 5G?`,
      (s) => `Other devices get 5G here, but my ${s} stays on LTE—how do I troubleshoot?`,
    ],
    paraphraseTemplates: [
      (s) => `What settings or band compatibility issues prevent a ${s} from connecting to 5G?`,
      (s) => `Everyone else has 5G except my ${s}; what should I check on the phone and plan?`,
      (s) => `How can I check whether my ${s} model variant and SIM support 5G here?`,
      (s) => `Why is my ${s} stuck on 4G/LTE when 5G coverage is available?`,
    ],
  },
  {
    intent: 'volte_voice_calls',
    category: 'technical_support',
    expected_source_id: 'kb-tech-quality-01',
    slots: [
      'cannot make outgoing calls', 'cannot receive incoming calls', 'calls drop immediately on setup',
      'both incoming and outgoing calls fail', 'VoLTE toggle is missing on my phone',
      'calls fail when 4G/5G data is active', 'my older non-VoLTE phone lost calling',
      'dual-SIM is routing voice to the wrong line', 'calls take 15 seconds to connect',
      'incoming calls go straight to voicemail', 'no audio during outgoing calls',
      'call setup fails indoors', 'VoLTE is disabled after an OS update',
      'calls fail on my imported handset', 'voice calls drop back to 2G',
      'outgoing calls end with call failed', 'cannot dial emergency or local numbers',
      'incoming calls never ring on my screen', 'VoLTE provisioning missing on SIM',
      'calls fail when switching towers', 'voice calls fail on my eSIM line',
      'older 3G handset cannot place calls', 'call waiting and VoLTE conflict',
      'dual-SIM data SIM blocks voice calls', 'calls fail after SIM replacement',
    ],
    baseTemplates: [
      (s) => `I am having a voice-call issue: ${s}. How do I troubleshoot VoLTE?`,
      (s) => `My phone ${s}—what VoLTE, SIM provisioning, and network mode settings should I check?`,
      (s) => `Could a 3G shutdown or missing VoLTE setting explain why ${s}?`,
      (s) => `How do I diagnose voice calling when ${s}?`,
      (s) => `What compatibility and dual-SIM checks apply when ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Please help with VoLTE calling troubleshooting because ${s}.`,
      (s) => `Why is it that ${s}, and how do I verify VoLTE compatibility on my device?`,
      (s) => `What should I check in phone settings and SIM provisioning when ${s}?`,
      (s) => `Can you walk me through fixing voice calls when ${s}?`,
    ],
  },
  {
    intent: 'vowifi_errors',
    category: 'technical_support',
    expected_source_id: 'kb-tech-quality-01',
    slots: [
      'SIP 403 Forbidden', 'IMS registration failed', 'E911 address required',
      'VoWiFi Error REG09', 'SIP 408 Request Timeout', 'IMS 500 Server Error',
      'REG99 Unable to connect', 'ER081 ISP connection error', 'SIP 503 Service Unavailable',
      'E911 emergency location invalid', 'VoWiFi Error WFC-001', 'IMS PDN connection rejected',
      'SIP 401 Unauthorized', 'ER05 Invalid SIM for Wi-Fi Calling', 'IKEv2 tunnel setup failed',
      'DNS resolution error for epdg', 'VoWiFi stuck on enabling', 'IMS not provisioned on account',
      'SIP 480 Temporarily Unavailable', 'E911 regional restriction error', 'REG90 Certificate error',
      'ER082 Router firewall blocking VoWiFi', 'IMS voice domain mismatch', 'VoWiFi drops on mesh Wi-Fi',
      'SIP 486 Busy Here on Wi-Fi Calling',
    ],
    baseTemplates: [
      (s) => `Wi-Fi Calling (VoWiFi) fails with "${s}" on my phone. What should I record and check?`,
      (s) => `I keep getting the VoWiFi error "${s}", though regular cellular calls work fine.`,
      (s) => `How do I troubleshoot VoWiFi error "${s}" and check emergency-address eligibility?`,
      (s) => `My handset displays "${s}" when enabling Wi-Fi Calling—can you explain what to check?`,
      (s) => `What information does technical support need to investigate VoWiFi "${s}"?`,
    ],
    paraphraseTemplates: [
      (s) => `VoWiFi shows "${s}" on my Wi-Fi network; what diagnostics are needed?`,
      (s) => `Normal cellular calling works, but Wi-Fi Calling throws "${s}". How do we check it?`,
      (s) => `What should I verify for account provisioning and E911 when VoWiFi gives "${s}"?`,
      (s) => `Can you help escalate VoWiFi error "${s}" to the voice-network team?`,
    ],
  },
  {
    intent: 'router_admin_password',
    category: 'technical_support',
    expected_source_id: 'kb-tech-router-01',
    slots: [
      'TP-Link Archer AX55', 'ASUS RT-AX58U', 'Huawei HG8245H', 'ZTE F670L',
      'MikroTik hAP ax2', 'Nokia Beacon 2', 'Zyxel EX3301', 'D-Link DIR-X1860',
      'Netgear Nighthawk RAX50', 'Fritz!Box 7590', 'TP-Link EX220', 'Huawei OptiXstar EG8145X6',
      'ZTE ZXHN H298A', 'ASUS ZenWiFi XT8', 'Linksys Hydra 6', 'Tenda RX2 Pro',
      'Keenetic Hopper', 'Mercusys MR70X', 'Sagemcom F@st 5670', 'Technicolor CGA4233',
      'Ubiquiti UniFi Express', 'Zyxel VMG3625', 'TP-Link Deco X50', 'Huawei AX3 Pro',
      'D-Link M15 Eagle Pro',
    ],
    baseTemplates: [
      (s) => `How do I recover or change the router administrator password on my ${s}?`,
      (s) => `I forgot the admin login for the management interface on my ${s}—what should I do?`,
      (s) => `Does changing the administrator password on my ${s} also change my Wi-Fi password?`,
      (s) => `Is it safe to use a default admin password on my ${s}, or how do I recover access?`,
      (s) => `Where do I find model-specific steps to reset the admin login on a ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `I can't log into the router admin panel on my ${s}; how do I recover the admin password?`,
      (s) => `Will updating the ${s} configuration interface password affect my wireless Wi-Fi key?`,
      (s) => `What is the approved credential recovery process for a ${s} router admin login?`,
      (s) => `How do I update the management password on my ${s} securely?`,
    ],
  },
  {
    intent: 'router_led_warning',
    category: 'technical_support',
    expected_source_id: 'kb-tech-router-01',
    slots: [
      'steady red LOS light', 'flashing red LOS light', 'flashing green PON light',
      'steady red Alarm light', 'red WAN indicator', 'flashing orange Internet LED',
      'red DSL light', 'blinking red Power LED', 'amber LAN port light',
      'off PON light with red LOS', 'flashing red WAN LED', 'steady orange Internet light',
      'blinking green DSL indicator', 'red optical Alarm LED', 'flashing red Internet light',
      'solid amber WAN light', 'rapidly blinking LOS LED', 'red Status light on fiber ONT',
      'unlit WAN port LED', 'blinking red Optical light', 'solid red Broadband LED',
      'flashing amber DSL light', 'red System Alarm LED', 'slowly pulsing red Internet LED',
      'off Internet LED with steady Power',
    ],
    baseTemplates: [
      (s) => `My router is showing a ${s}, and the connection is down. What does it mean?`,
      (s) => `What should I check when my fiber or DSL router has a ${s}?`,
      (s) => `I see a ${s} on my router—is it safe to inspect the fiber cable myself?`,
      (s) => `Does a ${s} always mean the exact same fault across all router models?`,
      (s) => `What details should I provide to technical support about a ${s} on my router?`,
    ],
    paraphraseTemplates: [
      (s) => `There is a ${s} on my modem/router; how do I diagnose it safely?`,
      (s) => `Can you tell me what a ${s} indicates and whether I should touch the optical cable?`,
      (s) => `My router indicator shows a ${s}—what model-specific checks apply?`,
      (s) => `Why is there a ${s} on my router, and what info do you need to escalate?`,
    ],
  },
  {
    intent: 'router_advanced_config',
    category: 'technical_support',
    expected_source_id: 'kb-tech-router-01',
    slots: [
      'enabling bridge mode for my own mesh router', 'looking up PPPoE connection credentials',
      'configuring port forwarding for a home NAS', 'setting up port forwarding for a security camera',
      'forwarding ports for a WireGuard VPN server', 'enabling bridge mode on a fiber ONT',
      'configuring port forwarding for a game server', 'setting up PPPoE on a third-party router',
      'forwarding ports for a home-automation hub', 'checking if my connection has a public IP for port forwarding',
      'switching the ISP router into bridge mode', 'obtaining authenticated PPPoE username and password',
      'configuring port forwarding for Plex remote access', 'bridging a 5G CPE to an enterprise firewall',
      'setting up PPPoE VLAN tagging on fiber', 'forwarding ports for an SSH bastion',
      'checking CGNAT limitations on port forwarding', 'putting a dual-band ISP gateway in bridge mode',
      'configuring port forwarding for a Minecraft server', 'retrieving PPPoE credentials through the portal',
      'bridging a DSL modem to an ASUS router', 'setting up port forwarding for a smart NVR',
      'configuring PPPoE on a MikroTik router', 'enabling bridge mode without breaking managed config',
      'forwarding TCP/UDP ports for remote desktop',
    ],
    baseTemplates: [
      (s) => `I need help ${s}. What do I need to check first?`,
      (s) => `Can you guide me through ${s}, and does it depend on my router model and IP type?`,
      (s) => `How do I safely handle ${s} without losing provider-managed connectivity?`,
      (s) => `What context should I share with home technical support for ${s}?`,
      (s) => `Is ${s} supported on every access technology, or do I need a public IP / auth check?`,
    ],
    paraphraseTemplates: [
      (s) => `What are the requirements and risks before ${s}?`,
      (s) => `How can I get authorized assistance for ${s} on my home broadband?`,
      (s) => `Does ${s} work on all ISP lines, and what router details are needed?`,
      (s) => `Please explain the prerequisites for ${s} on my connection.`,
    ],
  },
  {
    intent: 'roaming_eu_data',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-eu-01',
    slots: [
      'Germany', 'France', 'Poland', 'Spain', 'Italy',
      'Netherlands', 'Austria', 'Czech Republic', 'Sweden', 'Belgium',
      'Portugal', 'Greece', 'Ireland', 'Denmark', 'Finland',
      'Hungary', 'Romania', 'Bulgaria', 'Croatia', 'Slovakia',
      'Lithuania', 'Latvia', 'Estonia', 'Slovenia', 'Luxembourg',
    ],
    baseTemplates: [
      (s) => `I am traveling to ${s} (EU). Can I use my mobile data there, and what terms apply?`,
      (s) => `Does my plan include EU roaming data in ${s}, or is there a fair-use limit?`,
      (s) => `Before I fly to ${s}, what roaming settings and allowances should I verify?`,
      (s) => `How do data charges and partner networks work when roaming in ${s}?`,
      (s) => `Is roaming in ${s} automatically active, and do I need to enable data roaming on my phone?`,
    ],
    paraphraseTemplates: [
      (s) => `Will my mobile data work while visiting ${s} in the EU, and are there fair-use caps?`,
      (s) => `What should I check before using mobile data in ${s} (EU/EEA)?`,
      (s) => `Are my domestic data rates valid in ${s}, or do EU roaming limits apply?`,
      (s) => `Can I use cellular data in ${s} without an extra pack, and must data roaming be on?`,
    ],
  },
  {
    intent: 'roaming_pack_activate',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-packs-01',
    slots: [
      'a 7-day trip to Spain', 'a 14-day trip to Japan', 'a weekend trip to Germany',
      'a 10-day business trip to the UK', 'a 5-day trip to Poland', 'a 2-week trip to the USA',
      'a 10-day trip to Canada', 'a 7-day trip to Italy', 'a 5-day trip to France',
      'a 14-day trip to Australia', 'a 7-day trip to South Korea', 'a 4-day trip to Austria',
      'a 10-day trip to Portugal', 'a 7-day trip to Thailand', 'a 5-day trip to Belgium',
      'a 14-day trip to Brazil', 'a 6-day trip to Greece', 'a 3-day trip to Czech Republic',
      'a 10-day trip to Singapore', 'a 7-day trip to Sweden', 'a 12-day trip to Mexico',
      'a 5-day trip to Ireland', 'a 7-day trip to Croatia', 'a 14-day trip to India',
      'a 4-day trip to Netherlands',
    ],
    baseTemplates: [
      (s) => `How do I activate a roaming data pack before ${s}?`,
      (s) => `I'm preparing for ${s}—when does a scheduled roaming pack take effect?`,
      (s) => `What should I confirm about validity and destination coverage before buying a pack for ${s}?`,
      (s) => `Can I activate a travel data pack for ${s} in the app, or does a corporate SIM need an admin?`,
      (s) => `Which roaming pack details should I check before departing on ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `How can I schedule and enable a roaming bundle ahead of ${s}?`,
      (s) => `Before ${s}, how do I check roaming pack eligibility, price, and validity dates?`,
      (s) => `Where do I turn on a travel data add-on for ${s}?`,
      (s) => `If I buy a roaming pack now for ${s}, when does its validity period start?`,
    ],
  },
  {
    intent: 'roaming_pack_stopped',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-packs-01',
    slots: [
      'after only 2 days in Germany', 'halfway through my trip in Italy', 'while crossing into Austria',
      'on day 3 of a 7-day pack in France', 'shortly after landing in Spain', 'after switching to a partner network',
      'even though I barely used video', 'when I entered a border town', 'after restarting my phone in Poland',
      'on day 2 of my UK travel pack', 'while using maps in Portugal', 'on a multi-country trip in Europe',
      'after connecting to a new local carrier', 'two days before the pack expiry date',
      'on my secondary eSIM travel line', 'while tethering my laptop abroad',
      'after an overnight flight layover', 'on day 4 of a 10-day pack in the USA',
      'despite showing signal bars in Greece', 'when moving between regions in Canada',
      'after an app top-up abroad', 'before my scheduled return date',
      'while roaming on a corporate SIM', 'after toggling airplane mode in Sweden',
      'just 24 hours after activation',
    ],
    baseTemplates: [
      (s) => `My roaming data pack stopped working earlier than expected ${s}. Why did it stop?`,
      (s) => `I bought a multi-day roaming pack, but data cut off ${s}—what should we check?`,
      (s) => `Could expiry, country coverage, or partner-network issues explain why my pack stopped ${s}?`,
      (s) => `My travel pack is still within its dates, yet it stopped working ${s}. How do I check usage?`,
      (s) => `Why did my roaming pack stop ${s}, and how do I verify if it was applied to the right number?`,
    ],
    paraphraseTemplates: [
      (s) => `My travel data bundle quit working prematurely ${s}; what could be the reason?`,
      (s) => `Why did my roaming pack disconnect ${s} when I expected several more days?`,
      (s) => `Can you check the usage ledger for my roaming pack that stopped ${s}?`,
      (s) => `What causes a roaming add-on to stop working early ${s}?`,
    ],
  },
  {
    intent: 'no_service_abroad',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-charges-01',
    slots: [
      'arriving at Munich airport', 'landing in London Heathrow', 'crossing the border into Poland',
      'arriving in Rome', 'landing in Paris CDG', 'visiting Vienna',
      'arriving in Prague', 'landing in Madrid', 'driving near the Slovakian border',
      'arriving in Amsterdam', 'landing in Brussels', 'staying in Lisbon',
      'arriving in Athens', 'landing in Dublin', 'visiting Stockholm',
      'arriving in Budapest', 'landing in Bucharest', 'crossing into Slovenia',
      'arriving in Zagreb', 'landing in Helsinki', 'staying in Copenhagen',
      'arriving in Vilnius', 'landing in Riga', 'visiting Tallinn',
      'living near a national border at home',
    ],
    baseTemplates: [
      (s) => `I have no mobile network signal after ${s}. How do I connect to a partner network?`,
      (s) => `My phone shows "No Service" since ${s}—should I try manual network selection?`,
      (s) => `What roaming settings and SIM checks should I run when I have no signal after ${s}?`,
      (s) => `My phone accidentally latched onto a foreign network while ${s}. How do I avoid charges?`,
      (s) => `Why can't my phone register on any local carrier after ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `I lost all cellular service upon ${s}; what troubleshooting steps restore roaming?`,
      (s) => `How do I manually pick a partner carrier when my phone has no service after ${s}?`,
      (s) => `My device won't register abroad after ${s}—what should I verify first?`,
      (s) => `What do I check if my phone has no signal or connects to an unwanted foreign tower when ${s}?`,
    ],
  },
  {
    intent: 'roaming_spend_limit',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-charges-01',
    slots: [
      'before a trip to Asia', 'for my teenager’s phone abroad', 'while traveling near a border',
      'before a 2-week US trip', 'on my postpaid 50GB line', 'for a corporate traveler SIM',
      'to prevent accidental background data', 'before a trip to Turkey', 'to block paid voice and SMS too',
      'for my elderly parents traveling abroad', 'on a secondary dual-SIM line', 'before a trip to Egypt',
      'to set a monthly bill-cap threshold', 'for a family-plan child number', 'before visiting Switzerland',
      'to disable all international roaming', 'on an eSIM travel line', 'to receive usage alert notifications',
      'before a trip to UAE', 'for a company-issued iPhone', 'to stop automatic data roaming',
      'before a trip to Morocco', 'for a tablet cellular SIM', 'to lock roaming at the network level',
      'before a multi-country trip',
    ],
    baseTemplates: [
      (s) => `How do I set a roaming spending limit or disable roaming ${s}?`,
      (s) => `Is turning off data roaming on my phone enough ${s}, or do I need an account-level block?`,
      (s) => `Can I set a spending cap and alert threshold for roaming ${s}?`,
      (s) => `What is the difference between disabling data roaming on the handset and blocking all roaming ${s}?`,
      (s) => `If I turn off data roaming on my phone ${s}, can voice or SMS still incur charges?`,
    ],
    paraphraseTemplates: [
      (s) => `How can I cap roaming charges or block roaming completely ${s}?`,
      (s) => `Does a handset data-roaming toggle stop voice and SMS roaming fees ${s}?`,
      (s) => `What account-level spending controls are supported for roaming ${s}?`,
      (s) => `How do I prevent surprise roaming bills ${s}—phone setting or network block?`,
    ],
  },
  {
    intent: 'outage_check_area',
    category: 'technical_support',
    expected_source_id: 'kb-outage-status-01',
    slots: [
      'downtown Austin, TX', 'north Seattle, WA', 'central Chicago, IL', 'east Portland, OR',
      'south Denver, CO', 'west Boston, MA', 'midtown Atlanta, GA', 'downtown Miami, FL',
      'north Dallas, TX', 'east San Diego, CA', 'central Phoenix, AZ', 'west Minneapolis, MN',
      'south Charlotte, NC', 'downtown Nashville, TN', 'north Columbus, OH', 'east Raleigh, NC',
      'central Tampa, FL', 'west Orlando, FL', 'south Pittsburgh, PA', 'downtown Cleveland, OH',
      'north Indianapolis, IN', 'east Kansas City, MO', 'central Salt Lake City, UT', 'west Richmond, VA',
      'downtown Madison, WI',
    ],
    baseTemplates: [
      (s) => `Is there an active mobile or home-internet outage in ${s} right now?`,
      (s) => `My connection just dropped in ${s}—can you check the live outage status for my neighborhood?`,
      (s) => `Why do you need my specific neighborhood or address in ${s} to check for an outage?`,
      (s) => `Could you verify whether ${s} has a confirmed network incident or just a line fault?`,
      (s) => `Are other customers in ${s} experiencing a service outage today?`,
    ],
    paraphraseTemplates: [
      (s) => `Can you check the live incident map for a reported outage in ${s}?`,
      (s) => `My internet went out in ${s}; is there a known area outage or is it only my line?`,
      (s) => `Is there a confirmed service disruption affecting ${s} at the moment?`,
      (s) => `What details do you need to look up a possible outage in ${s}?`,
    ],
  },
  {
    intent: 'outage_cause_and_eta',
    category: 'technical_support',
    expected_source_id: 'kb-outage-status-01',
    slots: [
      'INC-44102', 'INC-44218', 'INC-44309', 'INC-44451', 'INC-44577',
      'INC-44612', 'INC-44703', 'INC-44890', 'INC-44915', 'INC-45004',
      'INC-45129', 'INC-45260', 'INC-45311', 'INC-45488', 'INC-45502',
      'INC-45637', 'INC-45719', 'INC-45844', 'INC-45901', 'INC-46015',
      'INC-46172', 'INC-46233', 'INC-46380', 'INC-46409', 'INC-46555',
    ],
    baseTemplates: [
      (s) => `What caused outage ${s}, and what is the estimated restoration time?`,
      (s) => `Is incident ${s} due to fiber damage or a power cut, and is the ETA guaranteed?`,
      (s) => `Can you share the latest approved cause and repair ETA for incident ${s}?`,
      (s) => `Why hasn't outage ${s} been fixed yet—has the restoration estimate been revised?`,
      (s) => `When will service be restored for ticket ${s}, and what caused the disruption?`,
    ],
    paraphraseTemplates: [
      (s) => `Do we have a confirmed root cause and customer ETA for incident ${s}?`,
      (s) => `Is the restoration time for outage ${s} a guarantee or an estimate that can change?`,
      (s) => `Please check the incident record for ${s} to see the cause and repair timeline.`,
      (s) => `What is the current update on why ${s} happened and when it will be resolved?`,
    ],
  },
  {
    intent: 'report_network_problem',
    category: 'technical_support',
    expected_source_id: 'kb-outage-reporting-01',
    slots: [
      'intermittent home fiber drops every evening', 'complete loss of mobile 5G signal on my street',
      'a leaning utility pole with an exposed telecom cable', 'continuous broadband disconnects since this morning',
      'a fallen mobile tower antenna after a storm', 'packet loss on my home router every night at 8 PM',
      'no voice or data at my service address', 'a damaged street-level fiber junction box',
      'recurring 4G drops during peak hours', 'intermittent Wi-Fi and Ethernet outages all week',
      'an exposed overhead telecom wire hanging low', 'zero signal inside and outside my building since yesterday',
      'repeated evening broadband latency spikes', 'a broken optical cable outside my house',
      'daily 9 PM home internet disconnects', 'sudden loss of 5G coverage across my block',
      'a cracked outdoor telecom cabinet', 'intermittent SMS and voice failures in my neighborhood',
      'continuous DSL sync drops since noon', 'a downed fiber line across the sidewalk',
      'evening-only broadband slowdowns and drops', 'complete home internet outage with red LOS light',
      'frequent call drops along my commute route', 'a vandalized street telecom box',
      'recurring midnight router disconnects',
    ],
    baseTemplates: [
      (s) => `I want to report a network issue: ${s}. What details should I include?`,
      (s) => `How do I log a formal incident ticket for ${s}?`,
      (s) => `I'm seeing ${s}—should I inspect it myself or escalate through an urgent channel?`,
      (s) => `What information does support need to open a ticket for ${s}?`,
      (s) => `Where do I report ${s} so the network operations team can investigate?`,
    ],
    paraphraseTemplates: [
      (s) => `How can I submit a network fault report regarding ${s}?`,
      (s) => `What diagnostic details are required to file a ticket for ${s}?`,
      (s) => `I need to report ${s}; what is the proper support or urgent safety channel?`,
      (s) => `Please tell me what to capture when reporting ${s}.`,
    ],
  },
  {
    intent: 'track_incident_ticket',
    category: 'technical_support',
    expected_source_id: 'kb-outage-reporting-01',
    slots: [
      'TKT-90112', 'TKT-90245', 'TKT-90388', 'TKT-90401', 'TKT-90519',
      'TKT-90673', 'TKT-90720', 'TKT-90854', 'TKT-90911', 'TKT-91008',
      'TKT-91142', 'TKT-91267', 'TKT-91390', 'TKT-91405', 'TKT-91533',
      'TKT-91681', 'TKT-91724', 'TKT-91899', 'TKT-91940', 'TKT-92017',
      'TKT-92156', 'TKT-92203', 'TKT-92348', 'TKT-92412', 'TKT-92575',
    ],
    baseTemplates: [
      (s) => `Can you check the current status and assigned team for my incident ticket ${s}?`,
      (s) => `Ticket ${s} has been unresolved for days—how do I escalate it?`,
      (s) => `What was the last update and next action on network ticket ${s}?`,
      (s) => `My recurring evening drops under ticket ${s} are still happening. Can you escalate?`,
      (s) => `Has a technician been assigned yet to my open report ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Could you look up the latest status and next step for ticket ${s}?`,
      (s) => `How do I escalate an unresolved network ticket like ${s}?`,
      (s) => `Please verify which team owns ticket ${s} and what the last update says.`,
      (s) => `Ticket ${s} hasn't moved—can we review its status and escalate if needed?`,
    ],
  },
  // --- Base intents that also have contrasting Hard-Negative counterparts (Section 10 pairs) ---
  {
    intent: 'slow_mobile_data',
    category: 'technical_support',
    expected_source_id: 'kb-tech-quality-01',
    slots: [
      'outdoors on 5G', 'while commuting on the train', 'inside my office building',
      'across all apps on my iPhone', 'only on video streaming apps', 'even with full 4G signal bars',
      'every evening at 7 PM', 'on my Samsung Galaxy S24', 'when using cellular data on my Pixel',
      'after switching to a 5G plan', 'in crowded downtown areas', 'only in one neighborhood',
      'with fluctuating LTE bars', 'after hitting 40GB this month', 'on my dual-SIM data line',
      'when moving between cell towers', 'on Android cellular data', 'only during afternoon hours',
      'across both browsers and social apps', 'indoors at home on 4G', 'while walking outside',
      'on my cellular iPad', 'after a recent OS update', 'on my prepaid mobile data',
      'when tethering on 5G',
    ],
    baseTemplates: [
      (s) => `My mobile cellular data is very slow ${s}. What should I check first?`,
      (s) => `Why is my 4G/5G mobile internet crawling ${s}, and what details should I collect?`,
      (s) => `How do I troubleshoot slow mobile data ${s}—airplane mode, network mode, or coverage?`,
      (s) => `My phone's cellular data speed dropped ${s}. How do we tell if it's congestion or my plan?`,
      (s) => `What basic steps fix slow mobile network speeds ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Cellular data on my phone is sluggish ${s}; what diagnostics should I run?`,
      (s) => `How can I figure out why my 4G/5G mobile connection is slow ${s}?`,
      (s) => `What information do you need to investigate slow mobile internet ${s}?`,
      (s) => `My smartphone's mobile data is lagging ${s}—what troubleshooting steps apply?`,
    ],
  },
  {
    intent: 'sms_verification_incoming',
    category: 'technical_support',
    expected_source_id: 'kb-tech-apn-01',
    slots: [
      'my bank’s login OTP', 'two-factor authentication from Google', 'WhatsApp verification code',
      'Telegram login SMS', 'PayPal security code', 'government portal 2FA SMS',
      'Apple ID verification text', 'Microsoft 2FA short code', 'airline check-in OTP',
      'crypto exchange security SMS', 'Amazon two-step verification', 'Uber login code',
      'Revolut confirmation SMS', 'Steam Guard SMS code', 'Wise transfer OTP',
      'Instagram 2FA text', 'Facebook login code', 'Stripe verification SMS',
      'healthcare portal OTP', 'tax-service login SMS', 'Discord 2FA code',
      'LinkedIn security text', 'TikTok verification SMS', 'Dropbox login code',
      'GitHub 2FA SMS',
    ],
    baseTemplates: [
      (s) => `I am not receiving incoming SMS verification codes for ${s}, though normal texts work.`,
      (s) => `Why aren't short-code OTP messages from ${s} arriving on my phone?`,
      (s) => `I can get regular person-to-person SMS, but ${s} never arrives. What should I check?`,
      (s) => `How do I troubleshoot missing incoming verification texts from ${s}?`,
      (s) => `What details do you need to escalate missing short-code SMS from ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Incoming 2FA SMS codes from ${s} aren't coming through, even though regular SMS works.`,
      (s) => `How can I fix not receiving verification texts from ${s}?`,
      (s) => `Regular texts arrive fine, so why are OTP codes from ${s} blocked or delayed?`,
      (s) => `What spam settings or routing checks apply when ${s} verification SMS fails to arrive?`,
    ],
  },
  {
    intent: 'change_wifi_password',
    category: 'technical_support',
    expected_source_id: 'kb-tech-router-01',
    slots: [
      'TP-Link Archer AX55', 'ASUS RT-AX58U', 'Huawei HG8245H', 'ZTE F670L',
      'Nokia Beacon 2', 'Zyxel EX3301', 'Netgear RAX50', 'Fritz!Box 7590',
      'TP-Link Deco X50', 'D-Link DIR-X1860', 'Sagemcom F@st 5670', 'Keenetic Hopper',
      'Huawei AX3 Pro', 'ASUS ZenWiFi XT8', 'Linksys Hydra 6', 'Tenda RX2 Pro',
      'Mercusys MR70X', 'Technicolor CGA4233', 'Zyxel VMG3625', 'TP-Link EX220',
      'Huawei EG8145X6', 'ZTE H298A', 'MikroTik hAP ax2', 'Ubiquiti UniFi Express',
      'D-Link M15',
    ],
    baseTemplates: [
      (s) => `How do I change the wireless Wi-Fi password on my ${s} router?`,
      (s) => `I want to update my home Wi-Fi network password on a ${s}—will devices disconnect?`,
      (s) => `What are the steps to set a new Wi-Fi security key on my ${s}?`,
      (s) => `Where in the ${s} app or router page do I change the Wi-Fi passphrase?`,
      (s) => `Can I update the wireless network password on my ${s} without changing the admin login?`,
    ],
    paraphraseTemplates: [
      (s) => `How can I set a new Wi-Fi password for my wireless network on a ${s}?`,
      (s) => `Please walk me through updating the Wi-Fi passphrase on my ${s} router.`,
      (s) => `If I change my home Wi-Fi password on the ${s}, do I have to reconnect all devices?`,
      (s) => `Where do I update wireless security settings on a ${s}?`,
    ],
  },
  {
    intent: 'physical_sim_replace_damaged',
    category: 'account_management',
    expected_source_id: 'kb-sim-replacement-01',
    slots: [
      'scratched and unreadable', 'cracked in half', 'bent during removal',
      'water-damaged', 'showing "No SIM installed" on my iPhone', 'corrupted after years of use',
      'chipped on the gold contacts', 'snapped when moving to a new tray', 'failing to register on any phone',
      'melted slightly near heat', 'broken at the nano-SIM cutout', 'unrecognized by two different phones',
      'physically worn out', 'damaged by a jammed SIM tray', 'peeling on the chip surface',
      'giving constant SIM card errors', 'split at the corner', 'oxidized from humidity',
      'crushed in a card adapter', 'no longer detected after a drop', 'bent in my wallet',
      'faulty physical chip', 'scratched from frequent swapping', 'stuck and bent in an old handset',
      'dead after static shock',
    ],
    baseTemplates: [
      (s) => `My physical SIM card is ${s}. How do I replace it while keeping my number?`,
      (s) => `I need a replacement physical SIM because mine is ${s}—what delivery options exist?`,
      (s) => `Can I order a new physical SIM for a ${s} card, or does a company SIM need admin approval?`,
      (s) => `How do I verify my account to replace a physical SIM that is ${s}?`,
      (s) => `What is the process to swap a ${s} physical SIM for a working one?`,
    ],
    paraphraseTemplates: [
      (s) => `My SIM card got ${s}; how can I get a physical replacement without losing my number?`,
      (s) => `How do I request a new physical SIM because my current one is ${s}?`,
      (s) => `What verification and pickup options apply when replacing a ${s} physical SIM?`,
      (s) => `My physical SIM is ${s}—can you explain how to replace it?`,
    ],
  },
  {
    intent: 'esim_transfer_new_phone',
    category: 'account_management',
    expected_source_id: 'kb-esim-activation-01',
    slots: [
      'from iPhone 13 to iPhone 16', 'from Pixel 7 to Pixel 9', 'from Galaxy S22 to Galaxy S24',
      'from iPhone 14 Pro to iPhone 16 Pro', 'from Android to a new iPhone 15', 'from iPhone 12 to Pixel 9',
      'from Galaxy S21 to Galaxy Z Flip 6', 'after my old phone screen broke', 'because my old phone was lost',
      'while I still have both phones working', 'from iPhone SE to iPhone 15', 'from OnePlus 11 to OnePlus 13',
      'from Pixel 8 to iPhone 16', 'after trading in my old handset', 'from Galaxy S23 to Galaxy S24 Ultra',
      'when upgrading to a new iPhone 16 Plus', 'from an older broken Android to Pixel 8a',
      'after resetting my previous phone', 'from iPhone 14 to Galaxy S24', 'when replacing a water-damaged phone',
      'from Xiaomi 13 to Xiaomi 14 Pro', 'while both devices are on Wi-Fi', 'from iPhone 15 to iPhone 16 Pro Max',
      'after my old handset stopped charging', 'from Pixel 6a to Pixel 9 Pro',
    ],
    baseTemplates: [
      (s) => `How do I move my existing eSIM ${s} without losing my phone number?`,
      (s) => `I want to transfer my primary eSIM ${s}. Does the old profile need to be deactivated first?`,
      (s) => `What is the eSIM reissue/transfer procedure ${s}?`,
      (s) => `Can I move my eSIM ${s} if I no longer have access to the previous device?`,
      (s) => `How does transferring an eSIM ${s} differ from adding a second eSIM line?`,
    ],
    paraphraseTemplates: [
      (s) => `What steps are needed to migrate my eSIM profile ${s}?`,
      (s) => `How do I reissue and move my eSIM ${s} onto the new handset?`,
      (s) => `If I transfer my eSIM ${s}, do I deactivate the old phone's profile first?`,
      (s) => `Can you guide me through moving my eSIM ${s}?`,
    ],
  },
  {
    intent: 'roaming_remaining_balance',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-packs-01',
    slots: [
      'my 5GB Europe pack', 'my 10GB Global travel pack', 'my 7-day roaming bundle',
      'my 3GB UK travel add-on', 'my 15GB USA roaming pack', 'my 2GB weekend roaming pass',
      'my 14-day Asia roaming pack', 'my 8GB EU travel bundle', 'my 1GB emergency roaming pack',
      'my 20GB international data pass', 'my 5-day Canada roaming pack', 'my 10-day Japan data bundle',
      'my 4GB Mediterranean pack', 'my 12GB Americas roaming pass', 'my 6GB Nordic travel pack',
      'my 3-day business trip pack', 'my 30-day multi-country pack', 'my 7GB Australia roaming pack',
      'my 5GB Central Europe bundle', 'my 10GB Western Europe pass', 'my 2GB short-trip pack',
      'my 15GB long-haul roaming bundle', 'my 8GB holiday data pack', 'my 4GB cross-border pack',
      'my 6GB summer roaming add-on',
    ],
    baseTemplates: [
      (s) => `How do I check how much roaming data is left on ${s}?`,
      (s) => `Where in the app can I view the remaining balance and expiry of ${s}?`,
      (s) => `Is the data left in ${s} shown separately from my domestic data balance?`,
      (s) => `Can you tell me how to check remaining megabytes and validity on ${s}?`,
      (s) => `I want to see my remaining travel allowance on ${s}—where do I look?`,
    ],
    paraphraseTemplates: [
      (s) => `Where can I see the remaining roaming allowance and end date for ${s}?`,
      (s) => `How do I verify my unused roaming data on ${s} separately from home data?`,
      (s) => `In the customer app, where is the remaining balance for ${s} displayed?`,
      (s) => `How much data is still available on ${s}, and how do I check it?`,
    ],
  },
  {
    intent: 'outage_notifications_manage',
    category: 'technical_support',
    expected_source_id: 'kb-outage-compensation-01',
    slots: [
      'my home fiber address', 'my primary mobile number', 'my apartment broadband line',
      'my 5G home router account', 'my family primary account', 'my office internet connection',
      'my secondary mobile line', 'my parents’ home broadband', 'my postpaid 50GB line',
      'my rural 5G broadband', 'my dual-SIM primary number', 'my student apartment fiber',
      'my small-business line', 'my backup broadband connection', 'my unlimited 5G plan',
      'my city fiber 500Mbps line', 'my partner’s mobile number', 'my weekend home router',
      'my SIM-only mobile line', 'my 1Gbps home fiber', 'my postpaid voice line',
      'my senior plan mobile number', 'my home LTE router', 'my 300Mbps fiber account',
      'my personal mobile account',
    ],
    baseTemplates: [
      (s) => `How do I subscribe to operational outage notifications for ${s}?`,
      (s) => `I want to receive service-incident SMS alerts for ${s} without enabling marketing ads.`,
      (s) => `Where do I manage outage alert preferences for ${s} separately from promo SMS?`,
      (s) => `Can I turn on critical outage notifications for ${s} in my account settings?`,
      (s) => `If I opt out of promotional texts on ${s}, will I still get outage alerts?`,
    ],
    paraphraseTemplates: [
      (s) => `How can I enable area outage alerts for ${s} while keeping marketing messages off?`,
      (s) => `Where are incident-notification preferences controlled for ${s}?`,
      (s) => `Does opting out of marketing SMS disable outage notifications for ${s}?`,
      (s) => `I'd like to turn on operational service alerts for ${s}—how do I set that?`,
    ],
  },
  {
    intent: 'consumer_outage_compensation',
    category: 'technical_support',
    expected_source_id: 'kb-outage-compensation-01',
    slots: [
      '18 hours without home fiber', '36 hours of mobile outage', 'a 24-hour broadband disruption',
      'two days with no home internet', 'a 12-hour area outage', 'three days of intermittent fiber',
      'a 30-hour network outage', '48 hours without 5G home internet', 'a full weekend without broadband',
      '15 hours of confirmed service loss', 'a 20-hour fiber cut', 'four days of degraded broadband',
      'a 26-hour local tower outage', '72 hours without home Wi-Fi', 'a 14-hour confirmed outage',
      'two evenings without internet', 'a 40-hour regional incident', '22 hours of no mobile service',
      'a 3-day storm-related outage', '16 hours of fiber downtime', 'a 28-hour broadband outage',
      'five days of partial outage', 'a 19-hour verified incident', '42 hours without home internet',
      'a 10-hour confirmed outage',
    ],
    baseTemplates: [
      (s) => `I had ${s} on my personal plan. Am I eligible for compensation or a bill credit?`,
      (s) => `Is there an automatic credit for ${s}, or do I need to submit a consumer claim?`,
      (s) => `Does a 24-hour rule automatically guarantee a credit after ${s}?`,
      (s) => `How is consumer outage compensation reviewed after ${s}?`,
      (s) => `What needs to be verified in the incident timeline before a credit is issued for ${s}?`,
    ],
    paraphraseTemplates: [
      (s) => `Can I get a consumer bill credit after experiencing ${s}?`,
      (s) => `Do I have to request a credit manually for ${s}, and is there a fixed formula?`,
      (s) => `How does your policy evaluate compensation for ${s} on a personal account?`,
      (s) => `After ${s}, what determines whether a consumer service credit applies?`,
    ],
  },
  {
    intent: 'billing_vat_tax_invoice',
    category: 'billing',
    expected_source_id: 'kb-billing-statements-01',
    slots: [
      'January 2026', 'February 2026', 'March 2026', 'April 2026', 'May 2026',
      'June 2026', 'July 2026', 'August 2026', 'September 2026', 'October 2026',
      'November 2026', 'December 2025', 'Q1 2026', 'Q2 2026', 'Q3 2026',
      'last month', 'the previous billing cycle', 'two months ago', 'this month', 'our annual renewal',
      'May 2025', 'August 2025', 'October 2025', 'November 2025', 'Q4 2025',
    ],
    baseTemplates: [
      (s) => `How do I download a VAT/tax invoice for my company account for ${s}?`,
      (s) => `My company tax invoice for ${s} has the wrong legal entity ID—how do I get it corrected?`,
      (s) => `Where in the portal can our business retrieve the official VAT invoice for ${s}?`,
      (s) => `What legal entity details are needed to issue or fix a company tax invoice for ${s}?`,
      (s) => `Can I get a formal VAT tax document for ${s} instead of a regular summary?`,
    ],
    paraphraseTemplates: [
      (s) => `Where can I access our corporate VAT invoice for ${s} or update the company code?`,
      (s) => `How do I request a corrected business tax invoice for ${s}?`,
      (s) => `Our accounting team needs the official VAT invoice for ${s}—how do we download it?`,
      (s) => `What is the business-billing process to fix a wrong tax ID on ${s}’s VAT invoice?`,
    ],
  },
];

// ---------------------------------------------------------------------------
// 20 Hard-Negative Intents (10 queries each -> 200 hard_negatives)
// None of these intent names overlap with BASE_INTENTS!
// ---------------------------------------------------------------------------
const HARD_NEGATIVES: readonly HardNegativeSpec[] = [
  {
    intent: 'roaming_non_eu_data',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-eu-01',
    queries: [
      'I am traveling to Switzerland—does my EU roaming data allowance apply there?',
      'Can I use my EU roaming data in Turkey without paying separate international rates?',
      'Is Switzerland included in standard EU/EEA roaming terms on my mobile plan?',
      'Will my domestic data work in Turkey under EU roaming rules, or are terms different?',
      'I am flying to Zurich, Switzerland; does EU roaming cover data usage there?',
      'Does my EU roaming allowance cover mobile data while visiting Istanbul, Turkey?',
      'Are Switzerland and Turkey treated like EU countries for roaming data?',
      'Before traveling to Geneva, Switzerland, can you confirm if EU roaming rates apply?',
      'I assumed Turkey was covered by European roaming—can I use EU data there?',
      'How do roaming terms in Switzerland differ from EU/EEA countries?',
    ],
  },
  {
    intent: 'contract_temporary_suspension',
    category: 'account_management',
    expected_source_id: 'kb-contract-suspension-01',
    queries: [
      'I will be away for two months—can I temporarily pause my service instead of cancelling?',
      'How do I put my mobile number on temporary suspension while I am abroad?',
      'I don’t want to permanently disconnect; I just want to pause my plan for 60 days.',
      'What are the fees and max duration for temporarily suspending my home internet?',
      'Can I temporarily freeze several employee mobile lines while our office is closed?',
      'If I am away for a semester, should I suspend my service temporarily or switch to a lower plan?',
      'How do I reactivate my number after a temporary vacation suspension?',
      'Does pausing my mobile service temporarily affect my bundled home internet?',
      'I am going away for a few weeks—how do I temporarily suspend my line without closing it?',
      'What is the eligibility for a temporary service pause rather than permanent termination?',
    ],
  },
  {
    intent: 'slow_home_wifi',
    category: 'technical_support',
    expected_source_id: 'kb-tech-router-01',
    queries: [
      'My home Wi-Fi is very slow on my laptop in the bedroom. How do I test Wi-Fi vs broadband?',
      'Why is my home Wi-Fi lagging on one phone while Ethernet on my PC is fast?',
      'My home router Wi-Fi speed dropped—should I test over an Ethernet cable near the router?',
      'Only one room in my house has slow home Wi-Fi; is that a broadband outage or local Wi-Fi?',
      'My home Wi-Fi is slow on all devices—how do I separate Wi-Fi issues from the fiber line?',
      'Should I restart my home router and check cables when home Wi-Fi is slow?',
      'Why is my home wireless network slow in the living room even though fiber lights are green?',
      'My home Wi-Fi bandwidth feels sluggish; how do I run a wired Ethernet comparison test?',
      'All smart TVs on my home Wi-Fi are buffering—how do I troubleshoot home broadband speed?',
      'Is slow home Wi-Fi handled differently from slow cellular mobile data?',
    ],
  },
  {
    intent: 'outgoing_sms_failure',
    category: 'technical_support',
    expected_source_id: 'kb-tech-apn-01',
    queries: [
      'I cannot send outgoing SMS text messages to anyone, though I can receive texts fine.',
      'Why do my outgoing SMS messages fail to send with a red exclamation mark?',
      'I receive verification texts normally, but every outgoing SMS I try to send fails.',
      'How do I troubleshoot outgoing SMS sending failures on my Android phone?',
      'My phone won’t send any outgoing text messages—what should I check?',
      'I can receive incoming SMS, so why are all my outgoing SMS texts failing?',
      'Is outgoing SMS failure a different troubleshooting path from missing OTP codes?',
      'Every time I try to send a text message, it says message not sent.',
      'Why am I unable to send outgoing SMS while mobile data and incoming texts work?',
      'My outgoing texts are stuck on sending—how do I fix outgoing SMS?',
    ],
  },
  {
    intent: 'esim_add_second_line',
    category: 'account_management',
    expected_source_id: 'kb-esim-activation-01',
    queries: [
      'I want to add a second eSIM line for my smartwatch while keeping my main phone eSIM.',
      'Can I install an additional eSIM line on my tablet and share my primary number?',
      'How do I add a companion eSIM for my cellular Apple Watch?',
      'Does my plan allow adding a second eSIM line for a laptop or GPS tracker?',
      'I already have a phone eSIM—can I add an extra eSIM for my connected car?',
      'What devices are eligible for an additional eSIM line on the same account?',
      'Do I need a companion-number feature to add a second eSIM on my watch?',
      'How does adding a second eSIM for a tablet differ from transferring my main eSIM?',
      'Can I get an additional eSIM profile for a second connected device?',
      'Are all eSIM-capable smartwatches and trackers supported for an extra line?',
    ],
  },
  {
    intent: 'suspected_sim_swap_fraud',
    category: 'account_management',
    expected_source_id: 'kb-sim-security-01',
    queries: [
      'My SIM was replaced without my permission and I was logged out of my banking app!',
      'I suddenly lost signal and got emails about password resets—I suspect unauthorized SIM-swap fraud!',
      'Someone swapped my mobile number onto another SIM without my consent; please escalate urgently!',
      'My line stopped working and my email and Telegram logged out—is this a SIM-swap attack?',
      'I think an attacker did an unauthorized SIM swap on my number; how do I freeze my line immediately?',
      'Please escalate to fraud/security: my SIM was changed without authorization an hour ago.',
      'Should I secure my email and bank accounts right now if I suspect a SIM-swap takeover?',
      'My number was ported or swapped without my approval and I see suspicious banking logins.',
      'Urgent security incident: my SIM was replaced by someone else—how do I suspend the line?',
      'I didn’t request a SIM replacement, yet my SIM deactivated and my accounts were accessed.',
    ],
  },
  {
    intent: 'autopay_update_card',
    category: 'billing',
    expected_source_id: 'kb-billing-autopay-01',
    queries: [
      'I want to keep autopay enabled, just update the expired Visa card saved on my account.',
      'How do I change the payment card used for automatic payments without turning autopay off?',
      'Can I add a second backup card to autopay in case my primary card declines?',
      'Where do I enter my new Mastercard details in the secure flow for automatic billing?',
      'My debit card was replaced by my bank—how do I swap the card on my existing autopay?',
      'Should I send my new card number in chat to update my automatic payment method?',
      'I want to switch my autopay from my old credit card to a new bank card.',
      'Does automatic billing support having multiple backup cards configured?',
      'How do I update my saved autopay card before next week’s automatic debit?',
      'I don’t want to disable autopay; I just need to replace the card on file.',
    ],
  },
  {
    intent: 'itemized_call_history',
    category: 'billing',
    expected_source_id: 'kb-billing-statements-01',
    queries: [
      'I need an itemized call and SMS usage list from 18 months ago, not a monthly invoice.',
      'How do I check if historical itemized call records from 2024 are still available?',
      'Is an itemized usage log retrieved the same way as a monthly VAT invoice?',
      'Where can I download a detailed list of all outgoing calls and timestamps for last quarter?',
      'I don’t need a tax invoice—I need an itemized call-by-call record for my line.',
      'How long are historical itemized call and data logs retained in the records system?',
      'Can I request an older itemized call statement from two years ago?',
      'Why does my monthly invoice not show every individual call and SMS timestamp?',
      'Where do I access an itemized usage breakdown rather than just the summary bill?',
      'Are old itemized call records always available to download from the app?',
    ],
  },
  {
    intent: 'roaming_calls_sms_rates',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-eu-01',
    queries: [
      'How much do incoming and outgoing voice calls and SMS cost when I am abroad?',
      'Does my roaming data price also apply to international voice calls back home?',
      'Are incoming calls free when roaming, or do calls and SMS have separate per-minute rates?',
      'What are the roaming call connection fees and billing increments for voice calls abroad?',
      'If I send an SMS while roaming in another country, is it billed from my data pack?',
      'How do roaming rates differ between calling the home country and calling a local number abroad?',
      'Can you check the country-specific voice and SMS roaming rate table for my destination?',
      'Why was I charged for an incoming call abroad when I had a roaming data pack active?',
      'Do voice calls, incoming calls, and SMS each have different roaming prices?',
      'How do I look up the exact per-minute roaming call rate before traveling?',
    ],
  },
  {
    intent: 'cruise_inflight_roaming',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-charges-01',
    queries: [
      'Will my standard roaming data pack work on a Mediterranean cruise ship?',
      'Can I use my land-based roaming plan on an international flight’s onboard cellular network?',
      'How is cruise ship maritime satellite roaming priced compared to ordinary land roaming?',
      'Should I turn on airplane mode on a flight or ship to avoid specialized satellite roaming charges?',
      'Does the carrier control the onboard cellular rates on airlines and cruise ships?',
      'Is an Atlantic cruise covered by my Europe roaming bundle?',
      'Why did I get a huge bill on a cruise ship even though I have an EU roaming plan?',
      'Is onboard airline Wi-Fi the same as inflight cellular roaming?',
      'Before boarding a cruise ship, what should I check about maritime mobile networks?',
      'Do standard roaming packs ever cover onboard aircraft satellite networks?',
    ],
  },
  {
    intent: 'router_factory_reset',
    category: 'technical_support',
    expected_source_id: 'kb-tech-router-01',
    queries: [
      'I want to do a full factory reset on my router—will it erase my Wi-Fi name and PPPoE settings?',
      'How long should I hold the physical reset button for a router factory reset?',
      'Is a factory reset better than a normal restart if my router has provider-managed credentials?',
      'What settings will I lose if I factory-reset my ISP fiber router right now?',
      'Should I contact technical support before factory-resetting a router with PPPoE config?',
      'Why shouldn’t I use a universal 10-second reset duration for every router model?',
      'Will a factory reset wipe my custom port forwarding and guest Wi-Fi configuration?',
      'When is a full factory reset necessary instead of a simple power restart?',
      'How do I make sure I have my provider configuration before doing a router factory reset?',
      'Does resetting a router to factory defaults restore the original Wi-Fi password on the sticker?',
    ],
  },
  {
    intent: 'business_sla_compensation',
    category: 'technical_support',
    expected_source_id: 'kb-outage-compensation-01',
    queries: [
      'Our company has a corporate SLA agreement—how do we claim SLA credits after a fiber outage?',
      'Does a business SLA compensation claim follow the same rules as a consumer outage credit?',
      'What exclusions and reporting deadlines apply to our enterprise SLA outage claim?',
      'How do we submit a verified SLA downtime credit request for our corporate internet line?',
      'Are business SLA credits automatic, or must our account manager file a formal claim?',
      'What documentation of the verified incident period is needed for a corporate SLA credit?',
      'Where do business customers escalate an SLA compensation dispute?',
      'How does a business-agreement SLA credit differ from a residential bill adjustment?',
      'We lost our corporate fiber circuit for 6 hours—how do we check our SLA credit eligibility?',
      'Who handles enterprise SLA claims when a dedicated business line goes down?',
    ],
  },
  {
    intent: 'prepaid_topup_rules',
    category: 'billing',
    expected_source_id: 'kb-billing-statements-01',
    queries: [
      'I have a prepaid SIM—do I get a monthly postpaid invoice due date or just top-up balance?',
      'How does balance deduction work on a prepaid account compared to a postpaid invoice?',
      'If my prepaid balance is too low on renewal day, do I get charged a postpaid late fee?',
      'Why doesn’t my prepaid number show an invoice due date in the billing section?',
      'Can I pay a prepaid balance top-up after a due date like a postpaid bill?',
      'What happens to service on a prepaid line when the credit balance hits zero?',
      'Do postpaid late-payment penalties apply to a pay-as-you-go prepaid SIM?',
      'How do prepaid 4-week renewals differ from postpaid monthly due dates?',
      'Where do I check my prepaid top-up history instead of a postpaid invoice?',
      'If I top up my prepaid account late, is there a reconnection fee or just plan renewal?',
    ],
  },
  {
    intent: 'corporate_data_sharing',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-bundles-01',
    queries: [
      'How do I share a pooled data allowance across 15 corporate employee SIM cards?',
      'Can our business account pool mobile data for company employees under one corporate plan?',
      'Is sharing data among employees handled by the consumer family-sharing feature?',
      'Who can authorize adding employee lines to a corporate shared data pool?',
      'How do we route a request to share data across multiple business-line SIMs?',
      'Can our company admin manage shared data limits for 20 staff phones?',
      'What is the business support process for multi-line corporate employee data sharing?',
      'Do employee SIMs on a corporate account use family data sharing or business pooling?',
      'How do I add a new employee number to our company’s shared data plan?',
      'We have a corporate account and want to pool data for field technicians.',
    ],
  },
  {
    intent: 'plan_downgrade_impact',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-switch-01',
    slots: [],
    queries: [
      'I want to downgrade from Unlimited Max to a cheaper 15GB plan—when does the lower price start?',
      'If I downgrade my mobile plan mid-cycle, do I get a refund or does it change next cycle?',
      'Will downgrading my tariff cancel my remaining handset instalment payments?',
      'How do I downgrade from 1Gbps home fiber to a 100Mbps plan without losing equipment?',
      'What happens to my streaming perk if I downgrade to a lower-tier mobile plan?',
      'Can I downgrade my plan anytime, or are there minimum-term restrictions?',
      'Does downgrading my postpaid plan forfeit unused data from the current month?',
      'How do I compare what I lose when downgrading from Pro 100GB to Essential 10GB?',
      'If I downgrade my tariff today, will my next bill immediately reflect the lower rate?',
      'Is downgrading a plan subject to different eligibility rules than upgrading?',
    ],
  } as unknown as HardNegativeSpec,
  {
    intent: 'marketing_sms_opt_out',
    category: 'technical_support',
    expected_source_id: 'kb-outage-compensation-01',
    queries: [
      'How do I stop receiving promotional and marketing SMS offers from the carrier?',
      'I want to opt out of advertising texts without turning off critical outage alerts.',
      'Where do I disable marketing SMS campaigns in my account notification preferences?',
      'If I unsubscribe from promotional messages, will I accidentally block service-outage SMS?',
      'How do I turn off all sales and promo notifications on my mobile number?',
      'I keep getting promo SMS about new tariffs—how do I opt out of marketing?',
      'Can I block promotional texts while keeping billing and network incident alerts active?',
      'Where is the toggle to stop marketing SMS vs operational alerts?',
      'Why am I still getting promotional offers by SMS after disabling marketing?',
      'How do I unsubscribe from carrier advertising messages?',
    ],
  },
  {
    intent: 'domestic_data_balance',
    category: 'product_inquiry',
    expected_source_id: 'kb-roaming-packs-01',
    queries: [
      'How do I check how much domestic mobile data I have left at home this month?',
      'Where can I see my regular home-network gigabytes remaining before my cycle resets?',
      'Is my domestic data balance in the app separate from my roaming pack balance?',
      'I’m not abroad—I just want to check my remaining monthly domestic data.',
      'How many gigabytes are left in my local domestic tariff for this billing period?',
      'Can I check my remaining domestic 4G/5G allowance via the customer portal?',
      'Why does my domestic data balance look different from my travel roaming pack?',
      'How do I see how much of my 30GB home data allowance I’ve used this month?',
      'Where do I check my local data usage at home without looking at roaming?',
      'Does using data at home affect my roaming pack balance or only my domestic balance?',
    ],
  },
  {
    intent: 'hotspot_tethering_separate',
    category: 'product_inquiry',
    expected_source_id: 'kb-tariff-catalog-01',
    queries: [
      'Does my plan have a separate hotspot tethering limit even though domestic data is unlimited?',
      'Can I use all of my mobile data as a Wi-Fi hotspot for my laptop, or is tethering capped?',
      'Why did my mobile hotspot stop working while my phone still has unlimited data?',
      'Are hotspot/tethering rules different from domestic fair-use and roaming allowances?',
      'How do I check the exact tethering allowance included in my mobile tariff?',
      'Is mobile hotspot usage charged extra or restricted on my unlimited plan?',
      'Can I share my phone’s connection via USB tethering without hitting a hotspot cap?',
      'Where in the plan terms does it specify whether hotspot tethering is included?',
      'Does tethering to a tablet count against a separate hotspot quota?',
      'Why is my hotspot speed slower than browsing directly on my phone?',
    ],
  },
  {
    intent: 'guest_wifi_setup',
    category: 'technical_support',
    expected_source_id: 'kb-tech-router-01',
    queries: [
      'How do I set up a separate guest Wi-Fi network for visitors on my router?',
      'Does every router model support guest Wi-Fi with client isolation?',
      'How do I give visitors Wi-Fi access without sharing my primary Wi-Fi password?',
      'Can I set an access-duration limit on a guest Wi-Fi network?',
      'Where do I configure a guest wireless network with its own strong password?',
      'If I enable guest Wi-Fi, can guests access my home NAS or local devices?',
      'Why doesn’t my ISP router menu show a guest Wi-Fi option?',
      'How do I turn off guest Wi-Fi after my friends leave?',
      'Is setting up guest Wi-Fi the same as changing my main Wi-Fi password?',
      'What security options should I enable when creating a guest Wi-Fi network?',
    ],
  },
  {
    intent: 'bereavement_estate_cancel',
    category: 'account_management',
    expected_source_id: 'kb-contract-cancel-01',
    queries: [
      'My father passed away—what bereavement documents are needed to close his mobile contract?',
      'How do I cancel an account on behalf of a deceased account holder?',
      'Can a family member terminate a deceased relative’s contract without estate documents?',
      'What is the designated bereavement/estate process for closing a mobile and fiber account?',
      'Do you disclose account details to relatives of a deceased customer without authorization?',
      'How does an estate representative submit a contract-termination request?',
      'What paperwork is required when acting under power of attorney to cancel a contract?',
      'Can I transfer or close my late spouse’s mobile line using the bereavement process?',
      'Where do I send estate documentation to settle a deceased customer’s final bill?',
      'Is closing a deceased person’s account handled differently from a standard cancellation?',
    ],
  },
];

// ---------------------------------------------------------------------------
// Build, Shuffle, Validate, and Write
// ---------------------------------------------------------------------------
function main(): void {
  const { seed, kbPath, outPath } = parseArgs(process.argv.slice(2));
  const kbSources = parseKbSources(kbPath);
  const rng = createRandom(seed);

  const baseRecords: Omit<DatasetRecord, 'id'>[] = [];
  const paraphraseRecords: Omit<DatasetRecord, 'id'>[] = [];
  const hardNegativeRecords: Omit<DatasetRecord, 'id'>[] = [];

  const intentCount = BASE_INTENTS.length;
  for (let idx = 0; idx < intentCount; idx += 1) {
    const spec = BASE_INTENTS[idx]!;
    if (kbSources.get(spec.expected_source_id) !== spec.category) {
      throw new Error(
        `KB mismatch for ${spec.intent}: ${spec.expected_source_id} -> ${spec.category}`,
      );
    }
    if (spec.slots.length < 20) {
      throw new Error(`Intent ${spec.intent} must have at least 20 slots, got ${spec.slots.length}`);
    }

    const baseTarget = Math.floor(1000 / intentCount) + (idx < 1000 % intentCount ? 1 : 0);
    const paraTarget = Math.floor(800 / intentCount) + (idx < 800 % intentCount ? 1 : 0);

    for (let i = 0; i < baseTarget; i += 1) {
      const slot = spec.slots[i]!;
      const baseFn = spec.baseTemplates[i % spec.baseTemplates.length]!;
      baseRecords.push({
        query: baseFn(slot),
        category: spec.category,
        intent: spec.intent,
        type: 'base',
        expected_source_id: spec.expected_source_id,
      });

      if (i < paraTarget) {
        const paraFn = spec.paraphraseTemplates[i % spec.paraphraseTemplates.length]!;
        paraphraseRecords.push({
          query: paraFn(slot),
          category: spec.category,
          intent: spec.intent,
          type: 'paraphrase',
          expected_source_id: spec.expected_source_id,
        });
      }
    }
  }

  for (const spec of HARD_NEGATIVES) {
    if (kbSources.get(spec.expected_source_id) !== spec.category) {
      throw new Error(
        `KB mismatch for hard negative ${spec.intent}: ${spec.expected_source_id} -> ${spec.category}`,
      );
    }
    if (spec.queries.length !== 10) {
      throw new Error(`Hard negative ${spec.intent} must have 10 queries, got ${spec.queries.length}`);
    }
    for (const query of spec.queries) {
      hardNegativeRecords.push({
        query,
        category: spec.category,
        intent: spec.intent,
        type: 'hard_negative',
        expected_source_id: spec.expected_source_id,
      });
    }
  }

  // Deterministic ordering: all 1,000 base queries first, then interleaved 800 paraphrases + 200 hard negatives
  const firstHalf = rng.shuffle(baseRecords);
  const secondHalf = rng.shuffle([...paraphraseRecords, ...hardNegativeRecords]);
  const combined = [...firstHalf, ...secondHalf];

  const finalRecords: DatasetRecord[] = combined.map((rec, idx) => ({
    id: `q-${String(idx + 1).padStart(4, '0')}`,
    ...rec,
  }));

  validateInvariants(finalRecords, kbSources);

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(
    outPath,
    `${finalRecords.map((record) => JSON.stringify(record)).join('\n')}\n`,
    'utf8',
  );

  const counts = finalRecords.reduce<Record<string, number>>((acc, r) => {
    acc[r.type] = (acc[r.type] ?? 0) + 1;
    return acc;
  }, {});
  const cats = finalRecords.reduce<Record<string, number>>((acc, r) => {
    acc[r.category] = (acc[r.category] ?? 0) + 1;
    return acc;
  }, {});

  console.log(`Generated ${finalRecords.length} queries -> ${outPath}`);
  console.log(`  Types: ${JSON.stringify(counts)}`);
  console.log(`  Categories: ${JSON.stringify(cats)}`);
}

function validateInvariants(records: readonly DatasetRecord[], kbSources: Map<string, Category>): void {
  if (records.length !== 2000) {
    throw new Error(`Expected 2000 records, got ${records.length}`);
  }

  const baseCount = records.filter((r) => r.type === 'base').length;
  const paraCount = records.filter((r) => r.type === 'paraphrase').length;
  const hnCount = records.filter((r) => r.type === 'hard_negative').length;
  if (baseCount !== 1000 || paraCount !== 800 || hnCount !== 200) {
    throw new Error(`Invalid split: base=${baseCount}, paraphrase=${paraCount}, hard_negative=${hnCount}`);
  }

  for (let i = 0; i < 1000; i += 1) {
    if (records[i]?.type !== 'base') {
      throw new Error(`Index ${i} must be 'base', got ${records[i]?.type}`);
    }
  }
  for (let i = 1000; i < 2000; i += 1) {
    if (records[i]?.type === 'base') {
      throw new Error(`Index ${i} must not be 'base'`);
    }
  }

  const seenIds = new Set<string>();
  const seenQueries = new Set<string>();
  const baseIntents = new Set<string>();
  const baseSourceIds = new Set<string>();
  const cyrillic = /[\u0400-\u04FF]/;

  for (const r of records) {
    if (seenIds.has(r.id)) throw new Error(`Duplicate id: ${r.id}`);
    seenIds.add(r.id);

    const norm = r.query.trim().toLowerCase();
    if (norm.length === 0) throw new Error(`Empty query on ${r.id}`);
    if (seenQueries.has(norm)) throw new Error(`Duplicate query: ${r.query}`);
    seenQueries.add(norm);

    if (cyrillic.test(r.query)) throw new Error(`Non-English Cyrillic text in ${r.id}`);
    if (!kbSources.has(r.expected_source_id)) {
      throw new Error(`Unknown expected_source_id ${r.expected_source_id} on ${r.id}`);
    }
    if (r.type === 'base') {
      baseIntents.add(r.intent);
      baseSourceIds.add(r.expected_source_id);
    }
  }

  for (const src of kbSources.keys()) {
    if (!baseSourceIds.has(src)) {
      throw new Error(`KB source ${src} has no base queries`);
    }
  }
  for (const r of records) {
    if (r.type === 'paraphrase' && !baseIntents.has(r.intent)) {
      throw new Error(`Paraphrase intent ${r.intent} not found in base queries`);
    }
    if (r.type === 'hard_negative' && baseIntents.has(r.intent)) {
      throw new Error(`Hard negative intent ${r.intent} collides with base intent`);
    }
  }
}

main();
