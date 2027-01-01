import DataTable from "./DataTable";
import StatusBadge from "./StatusBadge";
import { useEffect, useState, type FormEvent } from "react";
import { Activity, Check, Eye, Factory, Search, X, Pencil, Trash2,Clock,CheckCircle2,Boxes,ClipboardList,Printer } from "lucide-react";
import type { Language, Page, Role } from "../types";
import type { T } from "../copy";
import { BlockPurchaseWorkspace } from "./BlockPurchase";
import Modal from "./Modal";
import { PageHeading, StatCard, GraniteSwatch,EmptyState,KanbanBoard,showToast } from "./ui";
import { isBlank, hasDuplicateValue, isParseableDate, isValidMoney, isPercent, flagInvalid, fieldAt } from "../validation";
import { sanitizeText } from "../security";
import { useDebouncedValue } from "../performance";
import { CreditorLedger } from "./CreditorLedger";
import { AuditTrail } from "./AuditTrail";
import { BackupPanel } from "./BackupPanel";
import { createJournalEntry, journalEntryForVoucher, postJournalEntriesWithChanges, readJournal, commitInventoryMovementsAndJournalWithRows, readInventoryMovements, commitInventoryMovementWithRows } from "../erpTransactions";
import { applyPolishingDone, applyQcResult, qcThicknessIssue, normalizeSlabRow, canDo, compareCell, createApproval, planSlabDispatch, dispatchRowForSale, paymentApprovalFor, billRowForPurchase, ledgerRowForVoucher, salesInvoiceVoucherRowForInvoice, voucherRowForInvoice, salesInvoiceReversalVoucherRowForInvoice, customerReceiptReversalVoucherRowForInvoice, orderRowForQuotation, applyInvoiceToGst, applyInvoiceReversalToGst, quotationRowForEnquiry, payrollVoucherRowForPayroll, payrollReversalVoucherRowForPayroll, accountingReversalVoucherRow, blockCostingComputed, costReconciliationVariance, costingComputed, workerEfficiency, downloadCsv, logActivity, metricValueFor, moduleDemo, moduleAccountingLockReason, readActivity, readStoredRowsOrSeed, stockValuation, upsertRowById, writeStoredRows, yardRowFromPurchase, yardRowPreservingStatus } from "../data";

export const descriptions: Partial<Record<Page,[string,string]>> = {
    purchase:["Create purchase orders, receive granite blocks and track supplier bills.","परचेज ऑर्डर, ग्रेनाइट ब्लॉक की आवक और सप्लायर बिल देखें।"],
    blockYard:["Track each block, its dimensions, yard position and usable remnants. Partially used blocks are tracked by remaining dimensions. Block Details (View) show supplier + landed cost; history runs Purchase to Production via Stock Movements and the activity timeline.","हर ब्लॉक का माप, यार्ड लोकेशन और उपयोगी बचा हिस्सा ट्रैक करें। आंशिक उपयोग किए ब्लॉक शेष माप (Remaining Dimensions) से ट्रैक होते हैं। ब्लॉक विवरण (View) में सप्लायर + लैंडेड लागत दिखती है; इतिहास Purchase से Production तक Stock Movements और activity timeline से मिलता है।"],
    polishing:["Polish orders for a slab or slab group — Manual (labour-based) or Automatic (machine-based). Lifecycle: Pending → Issued → In Progress → Completed → QC Pending → Passed; rework is a separate expense with its own history.","स्लैब या स्लैब समूह के पॉलिशिंग ऑर्डर — Manual (श्रम आधारित) या Automatic (मशीन आधारित)। चरण: Pending → Issued → In Progress → Completed → QC Pending → Passed; रीवर्क अलग खर्च है और उसकी अलग हिस्ट्री रखी जाती है।"],
    slabInventory:["Track individual slabs, dimensions, thickness, finish and rack location. Status lifecycle: Newly Produced, Pending Polishing, Polishing In Progress, QC Pending, Available for Sale, Reserved, Sold, Dispatched; Rework and Rejected slabs stay out of saleable stock. Slab cost = allocated block cost + direct processing cost + allocated overhead; cost per sq.ft = total slab cost / saleable area. Leftover usable part and scrap are separate records, never loaded onto finished slabs.","हर स्लैब का माप, मोटाई, फिनिश और रैक लोकेशन ट्रैक करें। स्थिति चरण: Newly Produced, Pending Polishing, Polishing In Progress, QC Pending, Available for Sale, Reserved, Sold, Dispatched; Rework और Rejected स्लैब बिक्री योग्य स्टॉक से बाहर रहते हैं। स्लैब लागत = आवंटित ब्लॉक लागत + प्रत्यक्ष प्रोसेसिंग लागत + आवंटित ओवरहेड; प्रति वर्ग फुट लागत = कुल स्लैब लागत / बिक्री योग्य क्षेत्र। बचा उपयोगी हिस्सा और स्क्रैप अलग रिकॉर्ड हैं, तैयार स्लैब पर नहीं डाले जाते।"],
    quality:["Inspector checks every slab — surface, crack, colour, patch, actual thickness, dimension, polish quality, edge. Final decision: Pass / Rework / Reject. Grades A/B/C are configurable by admin.","निरीक्षक हर स्लैब जाँचता है — सतह, दरार, रंग, पैच, वास्तविक मोटाई, माप, पॉलिश गुणवत्ता, किनारा। अंतिम निर्णय: Pass / Rework / Reject। ग्रेड A/B/C एडमिन द्वारा कॉन्फ़िगर किए जा सकते हैं।"],
    sales:["Manage customer orders, slab allocation and dispatch.","ग्राहक ऑर्डर, स्लैब आवंटन और डिस्पैच प्रबंधित करें।"],
    accounting:["Review receipts, payments and factory expenses.","रसीद, भुगतान और फैक्ट्री खर्च देखें।"],
    reports:["Analyze production, inventory, wastage, costing and sales.","प्रोडक्शन, स्टॉक, वेस्टेज, लागत और बिक्री का विश्लेषण करें।"],
    users:["Manage user accounts and role-based factory access.","यूजर अकाउंट और भूमिका के अनुसार फैक्ट्री एक्सेस प्रबंधित करें।"],
    maintenance:["Schedule preventive maintenance and track machine breakdowns.","मशीन की नियमित मेंटेनेंस और खराबी ट्रैक करें।"],
    settings:["Configure factory preferences, numbering and workflow defaults.","फैक्ट्री की प्राथमिकताएँ, नंबरिंग और वर्कफ़्लो सेट करें।"],
    edgeCutting:["Size-cut slabs to required dimensions and track edge jobs.","स्लैब को ज़रूरी साइज़ में काटें और एज कटिंग जॉब देखें।"],
    tileInventory:["Track granite tile stock by size, thickness and rack location.","ग्रेनाइट टाइल स्टॉक साइज़, मोटाई और रैक लोकेशन से देखें।"],
    quotations:["Create customer quotations and track acceptance.","ग्राहक कोटेशन बनाएँ और स्वीकृति ट्रैक करें।"],
    invoices:["Issue invoices, track payment status and dues.","इनवॉइस जारी करें, भुगतान स्थिति और बकाया देखें।"],
    dispatch:["Plan vehicle loading, dispatch and delivery confirmation.","वाहन लोडिंग, डिस्पैच और डिलीवरी पुष्टि देखें।"],
    enquiries:["Capture customer enquiries and follow up to orders.","ग्राहक पूछताछ दर्ज करें और ऑर्डर तक फॉलो-अप करें।"],
    attendance:["Mark daily staff attendance by shift.","शिफ्ट अनुसार कर्मचारियों की रोज़ उपस्थिति दर्ज करें।"],
    payroll:["Generate monthly salary with PF/ESI deductions.","PF/ESI कटौती के साथ मासिक वेतन बनाएँ।"],
    ledger:["Review account heads, balances and reconciliation.","खाता हेड, बैलेंस और मिलान स्थिति देखें।"],
    gst:["Track GST returns, taxable value and due dates.","GST रिटर्न, कर योग्य मूल्य और देय तिथियाँ देखें।"],
    roles:["Configure role-based access for factory users.","फैक्ट्री यूजर के लिए भूमिका अनुसार एक्सेस सेट करें।"],
    auditLog:["Review every recorded action with user and time.","हर दर्ज कार्रवाई यूजर और समय के साथ देखें।"],
    company:["Manage companies, branches and factory locations.","कंपनियाँ, शाखाएँ और फैक्ट्री लोकेशन प्रबंधित करें।"],
    rawMaterial:["Track cutting and polishing consumables stock.","कटिंग और पॉलिशिंग उपभोग सामग्री का स्टॉक देखें।"],
    planning:["Plan block cutting jobs by machine and schedule.","मशीन अनुसार ब्लॉक कटिंग जॉब की योजना बनाएँ।"],
    stockMovements:["System stock transaction history — movements are recorded by processes, not edited by hand (reversal/adjustment only).","सिस्टम स्टॉक लेन-देन इतिहास — मूवमेंट प्रक्रियाओं से दर्ज होते हैं, हाथ से संपादित नहीं (केवल रिवर्सल/समायोजन)।"],
    productionOrders:["Official cutting orders per block — machine, operator, target thickness and lifecycle status.","प्रत्येक ब्लॉक के आधिकारिक कटिंग ऑर्डर — मशीन, ऑपरेटर, लक्षित मोटाई और स्थिति।"],
    costing:["Review block-wise cost, revenue and profit.","ब्लॉक अनुसार लागत, आय और लाभ देखें।"],
    productionDashboard:["Live summary of cutting jobs, machines and planned output.","कटिंग जॉब, मशीन और योजित आउटपुट का सारांश।"],
    unpolishedStock:["Slabs after cutting, individually tracked — Pending Polishing and Polishing In Progress until they move to finished stock after QC.","कटिंग के बाद के स्लैब, अलग-अलग ट्रैक — QC के बाद फिनिश्ड स्टॉक में जाने तक Pending Polishing और Polishing In Progress।"],
    finishedSlabs:["Polished slabs in finished stock — Available for Sale, Reserved or Sold; each slab keeps its own cost and location record.","फिनिश्ड स्टॉक में पॉलिश किए स्लैब — Available for Sale, Reserved या Sold; हर स्लैब की लागत और लोकेशन का अलग रिकॉर्ड रहता है।"],
    warehouses:["Warehouse, yard, zone and rack locations (Company → Branch → Factory → Warehouse → Yard/Zone/Row/Rack).","वेयरहाउस, यार्ड, ज़ोन और रैक लोकेशन (कंपनी → शाखा → फैक्ट्री → वेयरहाउस → यार्ड/ज़ोन/रो/रैक)।"],
    stockAdjustment:["Stock increase/decrease with reason — saved adjustments go for approval.","कारण के साथ स्टॉक बढ़त/कमी — सेव समायोजन अप्रूवल में जाता है।"],
    remnants:["Leftover block pieces returned to stock and scrap waste — scrap is recorded by type and quantity, remnants stay usable stock.","ब्लॉक के बचे टुकड़े स्टॉक में और स्क्रैप वेस्ट — स्क्रैप प्रकार व मात्रा से दर्ज होता है, बचा हिस्सा उपयोगी स्टॉक रहता है।"],
    costReconciliation:["Allocated production cost matched line-by-line with actual cost.","आवंटित उत्पादन लागत का वास्तविक लागत से मिलान।"],
    cuttingPlan:["Plan before cutting: block dimensions, target thickness, kerf, direction, planned cuts, expected output and waste. Single Blade cuts sequentially; Multi Blade cuts many at once.","कटिंग से पहले योजना: ब्लॉक माप, लक्षित मोटाई, कर्फ़, दिशा, योजित कट, अपेक्षित आउटपुट और वेस्ट। सिंगल ब्लेड क्रमशः काटता है; मल्टी ब्लेड एक साथ कई कट करता है।"],
    cuttingEntry:["Operator records start/end time, actual blades, slabs made, downtime and power units; slab generation starts on completion.","ऑपरेटर शुरू/समाप्त समय, वास्तविक ब्लेड, बने स्लैब, डाउनटाइम और बिजली यूनिट दर्ज करता है; पूरा होने पर स्लैब बनना शुरू होता है।"],
    stockTransfer:["Move a slab or block between locations — From/To location, date, user and approval history are recorded for every transfer (Yard, Cutting Area, Polishing Area, QC Area, Finished Goods Warehouse, Dispatch Area).","स्लैब या ब्लॉक का लोकेशन ट्रांसफर — हर ट्रांसफर पर From/To लोकेशन, तारीख, यूजर और अनुमोदन इतिहास दर्ज होता है (Yard, Cutting Area, Polishing Area, QC Area, Finished Goods Warehouse, Dispatch Area)।"],
    blockCosting:["Block costing from purchase price to finished slab: purchase, freight, loading, cutting, polishing, electricity & consumables and other heads add to total block cost; slab cost is allocated by saleable area/volume, cutting labour by machine time or production area, electricity by metered use, polishing by actual slab processing, rework direct to its slab.","खरीद मूल्य से फिनिश्ड स्लैब तक ब्लॉक लागत: खरीद, भाड़ा, लोडिंग, कटिंग, पॉलिशिंग, बिजली व उपभोग और अन्य हेड कुल लागत बनाते हैं; स्लैब लागत बिक्री योग्य क्षेत्र/आयतन से, कटिंग श्रम मशीन समय से, बिजली मीटर उपयोग से, पॉलिशिंग वास्तविक स्लैब प्रोसेसिंग से और रीवर्क सीधे संबंधित स्लैब पर आवंटित होती है।"],
    cutToSize:["Future Phase-2 Cut-to-Size products tracked product-wise. These screens stay placeholders until the tile / cut-to-size module goes live.","भविष्य Phase-2 कट-टू-साइज़ प्रोडक्ट प्रोडक्ट अनुसार ट्रैक होते हैं। टाइल / कट-टू-साइज़ मॉड्यूल लाइव होने तक ये स्क्रीन प्लेसहोल्डर रहती हैं।"],
    supplierBills:["Supplier bills against purchase orders — bill amount, GST and payment status per PO.","परचेज ऑर्डर के विरुद्ध सप्लायर बिल — हर PO पर बिल राशि, GST और भुगतान स्थिति।"],
    branches:["Branch setup for the company — code, city, type and status per branch.","कंपनी की ब्रांच सेटअप — हर ब्रांच का कोड, शहर, प्रकार और स्थिति।"],
    productionBatches:["Production batches from orders — block, machine, process, slab count and batch status (the traceability level between production order and individual slabs).","ऑर्डर से प्रोडक्शन बैच — ब्लॉक, मशीन, प्रक्रिया, स्लैब संख्या और बैच स्थिति (प्रोडक्शन ऑर्डर और व्यक्तिगत स्लैब के बीच ट्रेसेबिलिटी स्तर)।"],
    workerPerformance:["Worker performance by shift — slabs produced vs target and efficiency.","शिफ्ट अनुसार वर्कर प्रदर्शन — लक्ष्य के विरुद्ध बने स्लैब और दक्षता।"]
};

export const metricHi: Record<string,string> = {
    "Purchase orders":"खरीद ऑर्डर","Blocks received":"प्राप्त ब्लॉक","Pending inward":"लंबित आवक",
    "Available blocks":"उपलब्ध ब्लॉक","Reserved blocks":"आरक्षित ब्लॉक","Usable remnants":"उपयोगी बचे हिस्से",
    "Jobs in queue":"कतार में जॉब","Manual jobs":"मैनुअल जॉब","Automatic jobs":"ऑटोमैटिक जॉब",
    "Available slabs":"उपलब्ध स्लैब","Reserved slabs":"आरक्षित स्लैब","Total area (sq.ft)":"कुल क्षेत्र (वर्ग फुट)",
    "Inspections today":"आज की जाँच","Approved slabs":"स्वीकृत स्लैब","QC pending":"QC लंबित",
    "Open orders":"खुले ऑर्डर","Dispatched orders":"डिस्पैच ऑर्डर","Order value":"ऑर्डर मूल्य",
    "Receipts this month":"इस माह की रसीद","Payments this month":"इस माह के भुगतान","Pending reconciliation":"लंबित मिलान",
    "Slabs produced":"बने हुए स्लैब","Stock valuation (₹)":"स्टॉक मूल्य (₹)","Waste & rejection":"वेस्ट व अस्वीकृति",
    "Active users":"सक्रिय यूजर","Roles configured":"कॉन्फ़िगर भूमिकाएँ","Invitations pending":"लंबित आमंत्रण",
    "Registered machines":"पंजीकृत मशीनें","Preventive due":"मेंटेनेंस बकाया","Open breakdowns":"खुले ब्रेकडाउन",
    "Factory preferences":"फैक्ट्री प्राथमिकताएँ","Workflow rules":"वर्कफ़्लो नियम","Pending configuration":"लंबित कॉन्फ़िगरेशन",
    "Accepted quotations":"स्वीकृत कोटेशन","Quotation value":"कोटेशन मूल्य","Invoices issued":"जारी इनवॉइस","Pending payments":"लंबित भुगतान","Vehicles in transit":"ट्रांज़िट में वाहन","Delivered today":"आज डिलीवर","Pending loading":"लंबित लोडिंग","Open enquiries":"खुली पूछताछ","Enquiries today":"आज की पूछताछ","Converted orders":"बदले हुए ऑर्डर","Present today":"आज उपस्थित","On leave today":"आज छुट्टी पर","Total employees":"कुल कर्मचारी","Salary paid":"भुगतान हुआ वेतन","Pending payroll":"लंबित वेतन","Total payroll (₹)":"कुल वेतन (₹)","Total entries":"कुल प्रविष्टियाँ","Reconciled entries":"मिलान प्रविष्टियाँ","Pending returns":"लंबित GST रिटर्न","Returns filed":"दाखिल रिटर्न","GST payable (₹)":"देय GST (₹)","Permissions pending":"लंबित अनुमतियाँ","Activities today":"आज की गतिविधियाँ","Deleted records":"हटाए गए रिकॉर्ड","Approved actions":"स्वीकृत कार्रवाइयाँ","Completed jobs":"पूरे जॉब","Registered companies":"पंजीकृत कंपनियाँ","Active branches":"सक्रिय शाखाएँ","Pending setup":"लंबित सेटअप","Low stock items":"कम स्टॉक आइटम","Running jobs":"चालू जॉब","Jobs costed":"लागत किए जॉब","Cost per sq.ft":"लागत प्रति वर्ग फुट","Gross profit (₹)":"सकल लाभ (₹)","Slabs produced today":"आज बने स्लैब","Unpolished slabs":"अनपॉलिश स्लैब","Total warehouses":"कुल वेयरहाउस","Active warehouses":"सक्रिय वेयरहाउस","Total locations":"कुल लोकेशन","Adjustments today":"आज के समायोजन","Approved adjustments":"स्वीकृत समायोजन","Pending adjustments":"लंबित समायोजन","Remnant pieces":"बचे हिस्से","Scrap entries":"स्क्रैप प्रविष्टियाँ","Reconciled jobs":"मिलान जॉब","Variance (₹)":"अंतर (₹)","Completed orders":"पूरे ऑर्डर","Total plans":"कुल प्लान","Expected output (sq.ft)":"अपेक्षित आउटपुट (वर्ग फुट)","Expected waste (kg)":"अपेक्षित वेस्ट (kg)","Completed entries":"पूरी एंट्री","Pending entries":"लंबित एंट्री","Passed slabs":"पास स्लैब","Total transfers":"कुल ट्रांसफर","Pending transfers":"लंबित ट्रांसफर","Approved transfers":"अनुमोदित ट्रांसफर","Total blocks":"कुल ब्लॉक","Total cost (₹)":"कुल लागत (₹)","Avg block cost/sq.ft":"औसत ब्लॉक लागत/वर्ग फुट","Future products":"भविष्य प्रोडक्ट","Active-ready products":"सक्रिय-तैयार प्रोडक्ट","Bills this month":"इस माह के बिल","Pending bills":"लंबित बिल","Paid bills":"भुगतान बिल","Registered branches":"पंजीकृत शाखाएँ","Total workers":"कुल वर्कर","Active workers":"सक्रिय वर्कर","Shift A workers":"शिफ्ट A वर्कर","Total batches":"कुल बैच","Running batches":"चालू बैच","Completed batches":"पूरे बैच",
  "Available items":"उपलब्ध आइटम",
  "Available tiles":"उपलब्ध टाइल",
  "Dispatch movements":"डिस्पैच मूवमेंट",
  "Open quotations":"ओपन कोटेशन",
  "Rejected movements":"रिजेक्टेड मूवमेंट",
  "Reserved items":"आरक्षित आइटम",
  "Reserved tiles":"आरक्षित टाइल",
  "Scheduled orders":"निर्धारित ऑर्डर",
  "Total movements":"कुल मूवमेंट",
  "Total orders":"कुल ऑर्डर",
  "Total products":"कुल प्रोडक्ट",
};

export const colHi: Record<string,string> = {
    "PO NUMBER":"PO नंबर","PAY PERIOD":"वेतन अवधि","GST RATE (%)":"GST दर (%)","SUPPLIER":"सप्लायर","MATERIAL":"सामग्री","QUANTITY":"मात्रा","STATUS":"स्थिति","DATE":"तारीख",
    "BLOCK ID":"ब्लॉक ID","GRANITE":"ग्रेनाइट","DIMENSIONS (FT)":"माप (फीट)","WEIGHT":"वजन","YARD LOCATION":"यार्ड लोकेशन",
    "JOB ID":"जॉब ID","SLAB / BATCH":"स्लैब / बैच","POLISHING TYPE":"पॉलिशिंग प्रकार","MACHINE":"मशीन","ASSIGNED TO":"आवंटित",
    "SLAB ID":"स्लैब ID","FINISH / LOCATION":"फिनिश / लोकेशन","DIMENSIONS":"माप","THICKNESS":"मोटाई","QC ID":"QC ID",
    "INSPECTION":"जाँच","INSPECTOR":"निरीक्षक","RESULT":"परिणाम","ORDER ID":"ऑर्डर ID","CUSTOMER":"ग्राहक",
    "ORDER DETAILS":"ऑर्डर विवरण","ORDER QTY":"ऑर्डर मात्रा","VOUCHER":"वाउचर","PARTY / HEAD":"पार्टी / हेड",
    "TRANSACTION":"लेन-देन","AMOUNT":"राशि","TAXABLE AMOUNT (₹)":"कर योग्य राशि (₹)","PAYMENT MODE":"भुगतान तरीका","PAYMENT DATE":"भुगतान तारीख","PAYMENT REF":"भुगतान संदर्भ","REPORT ID":"रिपोर्ट ID","REPORT NAME":"रिपोर्ट नाम",
    "PERIOD":"अवधि","KEY METRIC":"मुख्य मेट्रिक","GENERATED BY":"द्वारा बनाया गया","USER ID":"यूजर ID","USER":"यूजर",
    "EMAIL":"ईमेल","ACCESS ROLE":"एक्सेस भूमिका","LAST ACTIVE":"आखिरी सक्रिय","TICKET ID":"टिकट ID",
    "MAINTENANCE TASK":"मेंटेनेंस कार्य","PRIORITY":"प्राथमिकता","SETTING":"सेटिंग","PREFERENCE":"पसंद",
    "CURRENT VALUE":"वर्तमान मान","SCOPE":"दायरा","UPDATED":"अपडेट",
    "REQUIRED SIZE":"ज़रूरी साइज़","SIZE":"साइज़","LOCATION":"लोकेशन","TILE ID":"टाइल ID","QUOTE ID":"कोट ID","ITEM DETAILS":"आइटम विवरण","QTY":"मात्रा","VALID TILL":"तक वैध","INVOICE ID":"इनवॉइस ID","ISSUE DATE":"जारी तिथि","DUE DATE":"देय तिथि","LR NUMBER":"LR नंबर","VEHICLE":"वाहन","DESTINATION":"गंतव्य","ENQUIRY ID":"पूछताछ ID","REQUIREMENT":"आवश्यकता","EMPLOYEE":"कर्मचारी","DEPARTMENT":"विभाग","SHIFT":"शिफ्ट","CHECK-IN":"चेक-इन","EARNINGS":"कमाई","DEDUCTIONS":"कटौती","NET PAY":"शुद्ध वेतन","ACCOUNT HEAD":"खाता हेड","DEBIT (₹)":"डेबिट (₹)","CREDIT (₹)":"क्रेडिट (₹)","BALANCE (₹)":"बैलेंस (₹)","RETURN":"रिटर्न","TAXABLE VALUE":"कर योग्य मूल्य","GST (₹)":"GST (₹)","ROLE":"भूमिका","ACCESS LEVEL":"एक्सेस स्तर","MODULES":"मॉड्यूल","USERS":"यूजर","TIME":"समय","ACTION":"कार्रवाई","COMPANY":"कंपनी","BRANCH":"शाखा","CITY":"शहर","TYPE":"प्रकार","ITEM":"आइटम","CATEGORY":"श्रेणी","UNIT":"इकाई","STOCK":"स्टॉक","REORDER LEVEL":"रीऑर्डर स्तर","BLOCK":"ब्लॉक","PLANNED OUTPUT":"आउटपुट योजना","SCHEDULED":"निर्धारित","PRODUCTION COST (₹)":"उत्पादन लागत (₹)","COST / SQ.FT":"लागत / वर्ग फुट","REVENUE (₹)":"आय (₹)","PROFIT (₹)":"लाभ (₹)","ORDER NO":"ऑर्डर नंबर","TARGET THICKNESS":"लक्षित मोटाई","PLANNED QTY":"योजित मात्रा","TXN ID":"लेन-देन आईडी","FROM":"से","TO":"तक","POLISH":"पॉलिश","COST (₹)":"लागत (₹)","RATE (₹/SQ.FT)":"दर (₹/वर्ग फुट)","BLOCK COST (₹)":"ब्लॉक लागत (₹)","CUTTING (₹)":"कटिंग (₹)","POLISHING (₹)":"पॉलिशिंग (₹)","SOURCE BLOCK":"मूल ब्लॉक","BATCH":"बैच","TRANSFER ID":"ट्रांसफर ID","SLAB / BLOCK":"स्लैब / ब्लॉक","FROM LOCATION":"से लोकेशन","TO LOCATION":"तक लोकेशन","APPROVAL":"अनुमोदन","PRODUCT":"प्रोडक्ट","PURCHASE (₹)":"खरीद (₹)","FREIGHT (₹)":"भाड़ा (₹)","LOADING (₹)":"लोडिंग (₹)","ELECTRICITY & CONSUMABLES (₹)":"बिजली व उपभोग (₹)","OTHER (₹)":"अन्य (₹)","TOTAL COST (₹)":"कुल लागत (₹)","AREA (SQ.FT)":"क्षेत्र (वर्ग फुट)","BILL NO":"बिल नंबर","BILL DATE":"बिल तारीख","WORKER":"वर्कर","SLABS TODAY":"आज के स्लैब","TARGET":"लक्ष्य","EFFICIENCY":"दक्षता","BRANCH CODE":"ब्रांच कोड","BRANCH NAME":"ब्रांच नाम","BATCH ID":"बैच ID","PROCESS":"प्रक्रिया","START DATE":"शुरू तारीख","SLABS":"स्लैब","OPERATIONS":"ऑपरेशन","PLAN ID":"प्लान ID","BLOCK DIMENSIONS":"ब्लॉक माप","KERF (MM)":"कर्फ़ (mm)","DIRECTION":"दिशा","PLANNED CUTS":"योजित कट","EXPECTED QTY":"अपेक्षित मात्रा","EXPECTED OUTPUT":"अपेक्षित आउटपुट","EXPECTED WASTE":"अपेक्षित वेस्ट","ENTRY ID":"एंट्री ID","START TIME":"शुरू समय","END TIME":"समाप्त समय","ACTUAL BLADES":"वास्तविक ब्लेड","SLABS MADE":"बने स्लैब","DOWNTIME":"डाउनटाइम","POWER (UNITS)":"बिजली (यूनिट)","SUPERVISOR":"सुपरवाइजर","REMARKS":"टिप्पणी","VOLUME (CFT)":"आयतन (घन फुट)","WEIGHT (KG)":"वजन (kg)","OUTPUT":"आउटपुट","FINISH":"फिनिश","LOCATION ID":"लोकेशन ID","NAME":"नाम","PARENT":"मूल स्थान","CAPACITY":"क्षमता","ADJ ID":"समायोजन ID","ITEM TYPE":"आइटम प्रकार","REASON":"कारण","QTY CHANGE":"मात्रा बदलाव","ALLOCATED (₹)":"आवंटित लागत (₹)","ACTUAL (₹)":"वास्तविक (₹)","VARIANCE (₹)":"अंतर (₹)","SURFACE QUALITY":"सतह गुणवत्ता","CRACK":"दरार","COLOUR VARIATION":"रंग विविधता","PATCH":"पैच","ACTUAL THICKNESS":"वास्तविक मोटाई","DIMENSION":"माप","POLISH QUALITY":"पॉलिश गुणवत्ता","EDGE CONDITION":"किनारा स्थिति","LABOUR COST (₹)":"श्रम लागत (₹)","MACHINE COST (₹)":"मशीन लागत (₹)","CONSUMABLES":"उपभोग सामग्री",
  "AMOUNT (₹)":"राशि (₹)",
  "GRADE":"ग्रेड",
  "HOURS":"घंटे",
  "ID":"ID",
  "LANDED COST":"लैंडेड लागत",
  "MODULE":"मॉड्यूल",
  "OPERATOR":"ऑपरेटर",
  "PLAN":"प्लान",
  "REF":"संदर्भ",
};

export function ModuleWorkspace({t,page,role,language}:{t:T;page:Page;role:Role;language:Language}) {
  const isHindi = language === "hi";
  const title = page === "settings" ? t.settingsPage : t[page];
  
  const demo = moduleDemo[page];
  const desc = descriptions[page] || ["Manage this factory workspace module.","इस फैक्ट्री मॉड्यूल को प्रबंधित करें।"];
  const [savedFilters] = useState(() => { try { const r = JSON.parse(localStorage.getItem(`stonexa-filters-${page}-v1`) ?? "null") as { q?: unknown; s?: unknown; d?: unknown } | null; return { q: typeof r?.q === "string" ? r.q : "", s: typeof r?.s === "string" ? r.s : "", d: typeof r?.d === "string" ? r.d : "" }; } catch { return { q: "", s: "", d: "" }; } });
  const [query,setQuery] = useState(savedFilters.q);
  const debouncedQuery = useDebouncedValue(query);
  const [notice,setNotice] = useState("");
  const storageKey = `stonexa-module-${page}-v1`;
  const [localRows,setLocalRows] = useState<string[][]>(() => page === "stockMovements"
    ? readInventoryMovements(window.localStorage).map(move => [
      move.documentNo || move.id,
      new Date(move.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
      move.itemId, move.from || "—", move.to || "—", `${move.quantity} ${move.unit}`,
      `${move.sourceId} · ${move.movement} · ${move.reason}`,
    ])
    : readStoredRowsOrSeed(storageKey, (demo?.rows || []).map(r => [...r])));
  const [storageWarning, setStorageWarning] = useState(false);
  useEffect(()=>{ if (page !== "stockMovements") setStorageWarning(!writeStoredRows(storageKey, localRows)); },[localRows,storageKey,page]);
  const columns = demo?.columns || ["ID","NAME","DETAILS","STATUS"];
  const [statusFilter,setStatusFilter] = useState(savedFilters.s);
  const [viewIdx,setViewIdx] = useState<number|null>(null);
  const [dateFilter,setDateFilter] = useState(savedFilters.d);
  const [sortCol,setSortCol] = useState<number|null>(null);
  const [sortDir,setSortDir] = useState(1);
  const [pageNum,setPageNum] = useState(1);
  const [pageSize,setPageSize] = useState(10);
  const toggleSort = (j:number) => { if (sortCol === j) setSortDir(d => -d); else { setSortCol(j); setSortDir(1); } };
  const statusColIdx = page === "stockMovements" ? -1 : (() => { const s = columns.findIndex(c => c === "STATUS" || c === "RESULT"); if (s >= 0) return s; const to = columns.indexOf("TO"); return to >= 0 ? to : columns.indexOf("FROM"); })();
  const statusOptions = statusColIdx >= 0 ? [...new Set(localRows.map(r => r[statusColIdx] ?? "").filter(Boolean))].sort() : [];
  const colOptions = (j:number) => { if (page === "invoices" && columns[j] === "PAYMENT MODE") return ["Cash", "Bank Transfer", "UPI", "Cheque", "NEFT/RTGS"]; const vals = [...new Set(localRows.map(r => r[j] ?? "").filter(Boolean))]; return vals.length >= 1 && vals.length <= 6 ? vals : null; };
  const dateColIdx = columns.findIndex(c => c === "DATE");
  const monthOf = (v: string) => { const parts = v.trim().split(/\s+/); return parts.length > 1 ? parts.slice(1).join(" ") : v; };
  const dateOptions = dateColIdx >= 0 ? [...new Set(localRows.map(r => monthOf(r[dateColIdx] ?? "")).filter(Boolean))].sort() : [];
  const indexedRaw = localRows.map((r,i) => [r,i] as const).filter(([r]) => r.join(" ").toLowerCase().includes(debouncedQuery.toLowerCase()) && (!statusFilter || statusColIdx < 0 || (r[statusColIdx] ?? "") === statusFilter) && (!dateFilter || dateColIdx < 0 || monthOf(r[dateColIdx] ?? "") === dateFilter));
  const indexed = sortCol !== null ? [...indexedRaw].sort((a,b) => compareCell(a[0][sortCol] ?? "", b[0][sortCol] ?? "") * sortDir) : indexedRaw;
  const totalPages = Math.max(1, Math.ceil(indexed.length / pageSize));
  const safePage = Math.min(pageNum, totalPages);
  const paged = indexed.slice((safePage - 1) * pageSize, safePage * pageSize);
  const rows = indexed.map(([r]) => r);
  const printModuleRegister = () => {
    const bodyClass = "stonexa-printing-module-register";
    document.body.classList.add(bodyClass);
    const cleanup = () => document.body.classList.remove(bodyClass);
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (error) { cleanup(); throw error; }
  };
  useEffect(()=>{ try { localStorage.setItem(`stonexa-filters-${page}-v1`, JSON.stringify({ q: query, s: statusFilter, d: dateFilter })); } catch { /* storage unavailable */ } },[page,query,statusFilter,dateFilter]);
  const metrics = demo?.metrics || ["Total records","Updated today","Pending actions"];
  const metricValue = (label:string) => {
    if (page === "reports") {
      const slabRows = (() => { return readStoredRowsOrSeed("stonexa-module-slabInventory-v1", (moduleDemo.slabInventory?.rows ?? []).map(r => [...r])); })();
      // v0.5: aggregate across demo stores instead of counting report rows
      if (label === "Slabs produced") { try { const j = JSON.parse(localStorage.getItem("stonexa-production-job-v1") ?? "{}") as { slabs?: unknown[] }; return String(Array.isArray(j.slabs) ? j.slabs.length : 0); } catch { return "0"; } }
      if (label === "Stock valuation (₹)") return `₹${stockValuation(slabRows).toLocaleString("en-IN")}`;
      if (label === "Waste & rejection") { let kg = 0; try { const j = JSON.parse(localStorage.getItem("stonexa-production-job-v1") ?? "{}") as { waste?: { qty?: unknown }[] }; if (Array.isArray(j.waste)) kg = j.waste.reduce((s, w) => s + (parseFloat(String(w?.qty ?? "")) || 0), 0); } catch { /* ignore */ } const rej = slabRows.filter(r => r[5] === "Rejected").length; return `${kg} kg · ${rej}`; }
    }
    return metricValueFor(label, localRows);
  };
  const [formOpen,setFormOpen] = useState(false);
  const [editIdx,setEditIdx] = useState<number|null>(null);
  const [formValues,setFormValues] = useState<string[]>([]);
  const [confirmRow,setConfirmRow] = useState<number|null>(null);
  useEffect(()=>{ if(!formOpen && viewIdx === null) return; const onKey=(e:KeyboardEvent)=>{ if(e.key==="Escape") { setFormOpen(false); setViewIdx(null); } }; window.addEventListener("keydown",onKey); return ()=>window.removeEventListener("keydown",onKey); },[formOpen,viewIdx]);
  const trapTab = (e:{key:string;shiftKey:boolean;preventDefault:()=>void;currentTarget:HTMLFormElement}) => { if(e.key!=="Tab") return; const els=[...e.currentTarget.querySelectorAll<HTMLElement>("input,select,textarea,button,[tabindex]:not([tabindex='-1'])")].filter(el=>!el.hasAttribute("disabled")); if(!els.length) return; const first=els[0], last=els[els.length-1]; if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); } else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); } };
  const openAdd = () => { if (page === "stockMovements" || !canDo(role, page, "add")) return; setEditIdx(null); setFormValues(columns.map(() => "")); setFormOpen(true); };
  const openEdit = (idx:number) => { if (page === "stockMovements" || !canDo(role, page, "edit")) return; setEditIdx(idx); setFormValues(columns.map((_,j) => localRows[idx]?.[j] ?? "")); setFormOpen(true); };
  const saveForm = (e:FormEvent) => {
    e.preventDefault();
    if (!canDo(role, page, editIdx === null ? "add" : "edit")) { setNotice(isHindi ? "इस कार्रवाई की अनुमति नहीं है।" : "You do not have permission to perform this action."); return; }
    const vals = formValues.map(v => sanitizeText(v));
    if (page === "stockTransfer" && (isBlank(vals[1] ?? "") || isBlank(vals[2] ?? "") || isBlank(vals[3] ?? "") || vals[2] === vals[3])) { setNotice(isHindi ? "आइटम, From और अलग To लोकेशन भरना जरूरी है।" : "Select an item, a source location and a different destination."); return; }
    if (page === "stockAdjustment") {
 const change = Number((vals[4] ?? "").replace(/[^0-9.+-]/g, ""));
 if (change === -1) { if (isBlank(vals[2] ?? "")) { setNotice(isHindi ? "Write-off के लिए मौजूदा Block/Slab ID भरें।" : "Enter the existing block/slab ID for write-off."); return; } }
 else if (change === 1) {
  const type = (vals[6] ?? "").trim();
  const required = type === "Block" ? [2,6,7,8,10,11,12] : type === "Slab" ? [2,6,7,8,9,10,11,13] : [6];
  if (required.some(index => isBlank(vals[index] ?? ""))) { setNotice(isHindi ? "Positive adjustment के लिए नया item ID, Item Type, Granite, Dimensions, Location, Cost और Block का Weight या Slab की Thickness व Finish भरें।" : "For a positive adjustment, enter a new item ID, item type, granite, dimensions, location, cost, and block weight or slab thickness and finish."); return; }
  const cost = Number((vals[11] ?? "").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(cost) || cost <= 0) { setNotice(isHindi ? "Cost शून्य से अधिक होना चाहिए।" : "Cost must be greater than zero."); return; }
  if (type === "Block" && !(Number((vals[12] ?? "").replace(/[^0-9.]/g, "")) > 0)) { setNotice(isHindi ? "Block का Weight शून्य से अधिक भरें।" : "Block weight must be greater than zero."); return; }
  if (type === "Slab" && !(Number((vals[9] ?? "").replace(/[^0-9.]/g, "")) > 0)) { setNotice(isHindi ? "Slab की Thickness शून्य से अधिक भरें।" : "Slab thickness must be greater than zero."); return; }
 } else { setNotice(isHindi ? "एक request में -1 pc write-off या +1 pc नया item ही दर्ज करें।" : "Each request supports either a -1 pc write-off or one +1 pc new item."); return; }
 if (change === 1 && (localRows.some(row => row[2] === vals[2]) || readStoredRowsOrSeed("stonexa-module-blockYard-v1", (moduleDemo.blockYard?.rows ?? []).map(r => [...r])).some(row => row[0] === vals[2]) || readStoredRowsOrSeed("stonexa-module-slabInventory-v1", (moduleDemo.slabInventory?.rows ?? []).map(r => [...r])).some(row => row[0] === vals[2]))) { setNotice(isHindi ? "यह Item ID पहले से मौजूद है।" : "This item ID already exists."); return; }
 vals[5] = "Pending";
}
    if (page === "stockTransfer") { vals[6] = "Pending"; vals[7] = "—"; }
    if (page === "blockCosting") { const computed = blockCostingComputed(vals); vals[8] = computed.total; vals[10] = computed.perSqFt; }
    if (page === "costReconciliation") { vals[4] = costReconciliationVariance(vals); }
    if (page === "costing") { const computed = costingComputed(vals); vals[5] = computed.production; vals[8] = computed.profit; }
    if (page === "workerPerformance") { vals[5] = workerEfficiency(vals); }
    if (isBlank(vals[0] ?? "")) {
      flagInvalid(fieldAt(document.querySelector(".app-modal") ?? document, 0));
      setNotice(isHindi ? "पहला पहचान/नाम वाला फ़ील्ड भरना जरूरी है।" : "The first ID/name field is required.");
      return;
    }
    const duplicate = hasDuplicateValue(vals[0] ?? "", localRows.filter((_, i) => i !== editIdx).map(row => String(row[0] ?? "")));
    if (duplicate) {
      flagInvalid(fieldAt(document.querySelector(".app-modal") ?? document, 0));
      setNotice(isHindi ? "यह ID पहले से मौजूद है।" : "This ID already exists.");
      return;
    }
    for (let j = 0; j < columns.length; j++) {
      const value = vals[j] ?? "";
      if (isBlank(value) || value === "—") continue;
      const header = columns[j] ?? "";
      if (/DATE/i.test(header) && !isParseableDate(value)) {
        flagInvalid(fieldAt(document.querySelector(".app-modal") ?? document, j));
        setNotice(isHindi ? `${header} में सही तारीख भरें (जैसे: 27 Dec 2026)।` : `Enter a valid date in ${header} (e.g. 27 Dec 2026).`);
        return;
      }
      if (/(₹|amount|cost|gst|debit|credit|balance|earnings|deductions|net pay|taxable|payable|salary)/i.test(header)) {
        
        if (!isValidMoney(value)) {
          flagInvalid(fieldAt(document.querySelector(".app-modal") ?? document, j));
          setNotice(isHindi ? `${header} में सही राशि (0 या अधिक) भरें।` : `Enter a valid amount (0 or more) in ${header}.`);
          return;
        }
      }
      if (/%|PERCENT|EFFICIENCY/i.test(header) && !isPercent(value.replace(/%$/, ""))) {
        flagInvalid(fieldAt(document.querySelector(".app-modal") ?? document, j));
        setNotice(isHindi ? `${header} में प्रतिशत (0-100) सही भरें।` : `Enter a valid percentage (0-100) in ${header}.`);
        return;
      }
    }
    const finalVals = page === "slabInventory" ? normalizeSlabRow(vals) : vals;
    let dispatchPlan: { nextRows: string[][]; area: number; cost: number; movements: Array<{ sourceId: string; itemId: string; movement: "OUT"; quantity: number; unit: string; from: string; to: string; reason: string }> } | null = null;
    if (editIdx !== null) {
      const lock = moduleAccountingLockReason(page, localRows[editIdx], finalVals);
      if (lock) {
        setNotice(isHindi ? "इस रिकॉर्ड से accounting या stock posting जुड़ी है। Reversal workflow के बिना इसे edit नहीं कर सकते।" : "This record has an accounting or stock posting. It cannot be edited without a reversal workflow.");
        return;
      }
    }
    if (page === "sales" && vals[4] === "Dispatched") {
      const saleId = vals[0];
      const alreadyDispatched = readInventoryMovements(window.localStorage).some(move => move.sourceId === saleId && move.movement === "OUT");
      if (!alreadyDispatched) {
        const qty = parseFloat((vals[3] ?? "").replace(/[^0-9.-]/g, "")) || 0;
        if (qty <= 0) { setNotice(isHindi ? "डिस्पैच के लिए ऑर्डर मात्रा शून्य से अधिक होनी चाहिए।" : "Order quantity must be greater than zero before dispatch."); return; }
        const inventoryRows = readStoredRowsOrSeed("stonexa-module-slabInventory-v1", (moduleDemo.slabInventory?.rows ?? []).map(r => [...r]));
        const plan = planSlabDispatch(inventoryRows, qty);
        if (!plan.valid) {
          const message = plan.reason === "insufficient-stock"
            ? (isHindi ? `पर्याप्त उपलब्ध स्लैब नहीं हैं। आवश्यक: ${qty.toFixed(2)} sq.ft, उपलब्ध: ${plan.area.toFixed(2)} sq.ft।` : `Insufficient available slab stock. Required: ${qty.toFixed(2)} sq.ft; available: ${plan.area.toFixed(2)} sq.ft.`)
            : plan.reason === "missing-cost"
              ? (isHindi ? "चुने गए स्लैब का लागत मूल्य उपलब्ध नहीं है। पहले Slab Cost अपडेट करें।" : "The selected slabs have no usable cost value. Update slab cost before dispatch.")
              : (isHindi ? "डिस्पैच मात्रा मान्य नहीं है।" : "Dispatch quantity is invalid.");
          setNotice(message);
          return;
        }
        dispatchPlan = {
          nextRows: plan.nextRows, area: plan.area, cost: plan.cost,
          movements: plan.slabIds.map(slabId => {
            const slab = inventoryRows.find(row => row[0] === slabId);
            return { sourceId: vals[0], itemId: slabId, movement: "OUT" as const, quantity: 1, unit: "slab",
              from: slab?.[10] || "Finished Stock", to: vals[1] || "Customer", reason: `Sales dispatch ${vals[0]}` };
          }),
        };
      }
    }
    setLocalRows(old => editIdx === null ? [...old, finalVals] : old.map((r,i) => i === editIdx ? finalVals : r));
    // Cross-module side effects are create-only; editing a record must not
    // create duplicate supplier bills, vouchers, quotations or dispatches.
    let extraNotice = "";
    if (editIdx === null) {
    // v0.5 cross-module flows (localStorage demo stores)
    const invKey = "stonexa-module-slabInventory-v1";
    if (page === "purchase") {
      const yr = yardRowFromPurchase(vals);
      if (yr) {
        const yard = readStoredRowsOrSeed("stonexa-module-blockYard-v1", (moduleDemo.blockYard?.rows ?? []).map(r => [...r]));
        const existing = yard.find(r => r[0] === yr[0]);
        writeStoredRows("stonexa-module-blockYard-v1", upsertRowById(yard, yardRowPreservingStatus(yr, existing)));
        const billRows = readStoredRowsOrSeed("stonexa-module-supplierBills-v1", (moduleDemo.supplierBills?.rows ?? []).map(r => [...r]));
        const br = billRowForPurchase(billRows, vals);
        if (br) writeStoredRows("stonexa-module-supplierBills-v1", [...billRows, br]);
      }
      if (vals[4] === "Pending") createApproval("Purchase approval", vals[0] || "", `${vals[2] ?? ""} · ${vals[3] ?? ""}`);
    } else if (page === "quality") {
      const invRows = readStoredRowsOrSeed(invKey, (moduleDemo.slabInventory?.rows ?? []).map(r => [...r]));
      const nextInvRows = applyQcResult(invRows, vals[1] ?? "", vals[4] ?? "", vals[12] ?? "");
      if (vals[1] && /^(Passed|Pass|Rework|Rejected)$/i.test(vals[4] ?? "")) commitInventoryMovementWithRows(window.localStorage, invKey, nextInvRows, { sourceId: vals[0] || `QC-${vals[1]}`, itemId: vals[1], movement: "ADJUST", quantity: 1, unit: "slab", reason: `QC result: ${vals[4]}` });
      else writeStoredRows(invKey, nextInvRows);
      if (vals[4] === "Rejected") createApproval("QC rejection", vals[1] || "", vals[0] || "");
      if (qcThicknessIssue(vals, invRows)) extraNotice = isHindi ? " चेतावनी: वास्तविक मोटाई सहनशीलता से बाहर है।" : " Warning: actual thickness is outside tolerance.";
    } else if (page === "accounting") {
      const pa = paymentApprovalFor(vals);
      if (pa) createApproval(pa.type, pa.entity, pa.detail);
      const accountingKey = "stonexa-module-accounting-v1";
      const ledgerKey = "stonexa-module-ledger-v1";
      const accountingRows = readStoredRowsOrSeed(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
      const mapped = journalEntryForVoucher(vals);
      if (!mapped) {
        setLocalRows(old => old.filter(row => row[0] !== finalVals[0]));
        setNotice(isHindi ? "Voucher का balanced Journal नहीं बना; entry सेव नहीं की गई।" : "A balanced journal could not be created; the voucher was not saved.");
        return;
      }
      const journal = createJournalEntry({ sourceId: mapped.sourceId, sourceModule: mapped.sourceModule, type: mapped.type, date: mapped.date, description: mapped.description, lines: mapped.lines });
      const ledRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
      const ledgerRow = ledgerRowForVoucher(ledRows, vals);
      try {
        postJournalEntriesWithChanges(window.localStorage, [journal], {
          [accountingKey]: JSON.stringify([...accountingRows, finalVals]),
          [ledgerKey]: JSON.stringify(ledgerRow ? [...ledRows, ledgerRow] : ledRows),
        }, "accounting.voucher.post", vals[0] || "voucher");
      } catch (error) {
        setLocalRows(old => old.filter(row => row[0] !== finalVals[0]));
        setNotice(isHindi ? `Voucher और Journal सेव नहीं हुए: ${error instanceof Error ? error.message : "जाँचें"}` : `Voucher and journal were not saved: ${error instanceof Error ? error.message : "please review"}`);
        return;
      }
    } else if (page === "enquiries" && vals[4] === "Converted") { const quotRows = readStoredRowsOrSeed("stonexa-module-quotations-v1", (moduleDemo.quotations?.rows ?? []).map(r => [...r])); const validTill = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); const qr = quotationRowForEnquiry(quotRows, vals, validTill); if (qr) writeStoredRows("stonexa-module-quotations-v1", [...quotRows, qr]);
    } else if (page === "quotations" && vals[5] === "Accepted") {
      const salesRows = readStoredRowsOrSeed("stonexa-module-sales-v1", (moduleDemo.sales?.rows ?? []).map(r => [...r]));
      const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      const orow = orderRowForQuotation(salesRows, vals, today);
      if (orow) writeStoredRows("stonexa-module-sales-v1", [...salesRows, orow]);
    } else if (page === "polishing" && (vals[5] === "Completed" || vals[5] === "Passed")) {
      const invRows = readStoredRowsOrSeed(invKey, (moduleDemo.slabInventory?.rows ?? []).map(r => [...r]));
      writeStoredRows(invKey, applyPolishingDone(invRows, vals[1] ?? ""));
    } else if (page === "stockAdjustment") {
      createApproval("Stock adjustment", vals[0] || "", vals[2] + " · " + (vals[4] ?? ""), { page: "stockAdjustment", row: [...vals] });
    } else if (page === "stockTransfer") {
      createApproval("Stock transfer", vals[0] || "", vals[1] + " · " + (vals[2] ?? "") + " → " + (vals[3] ?? ""), { page: "stockTransfer", row: [...vals] });
    }
    }
    if (page === "sales" && vals[4] === "Dispatched" && dispatchPlan) {
      const saleId = vals[0];
      const dispatchKey = "stonexa-module-dispatch-v1";
      const dispatchRows = readStoredRowsOrSeed(dispatchKey, (moduleDemo.dispatch?.rows ?? []).map(r => [...r]));
      const dispatchRow = dispatchRowForSale(dispatchRows, vals[1] ?? "", vals[5] ?? "");
      const nextSalesRows = editIdx === null ? [...localRows, finalVals] : localRows.map((row, index) => index === editIdx ? finalVals : row);
      const journal = createJournalEntry({
        sourceId: `${saleId}:DISPATCH-COGS`, sourceModule: "sales", type: "DISPATCH_COGS",
        date: new Date().toISOString().slice(0, 10), description: `Cost of goods sold on dispatch ${saleId}`,
        lines: [
          { account: "Cost of Goods Sold", debit: dispatchPlan.cost, credit: 0 },
          { account: "Inventory", debit: 0, credit: dispatchPlan.cost },
        ],
      });
      try {
        commitInventoryMovementsAndJournalWithRows(
          window.localStorage,
          "stonexa-module-slabInventory-v1",
          dispatchPlan.nextRows,
          dispatchPlan.movements,
          journal,
          {
            [storageKey]: JSON.stringify(nextSalesRows),
            ...(dispatchRow ? { [dispatchKey]: JSON.stringify([...dispatchRows, dispatchRow]) } : {}),
          },
        );
      } catch (error) {
        setLocalRows(old => editIdx === null ? old.filter(row => row[0] !== saleId) : old.map((row, index) => index === editIdx ? localRows[editIdx] : row));
        setNotice(isHindi ? `Dispatch accounting सेव नहीं हुआ: ${error instanceof Error ? error.message : "Journal जाँचें"}` : `Dispatch accounting was not saved: ${error instanceof Error ? error.message : "review the Journal"}`);
        return;
      }
    }
    if (page === "invoices" && (vals[3] === "Paid" || vals[3] === "Issued")) {
      const accountingKey = "stonexa-module-accounting-v1";
      const ledgerKey = "stonexa-module-ledger-v1";
      const gstKey = "stonexa-module-gst-v1";
      const accRows = readStoredRowsOrSeed(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
      const invoiceVoucher = salesInvoiceVoucherRowForInvoice(accRows, vals);
      // Aggregate GST only when the invoice voucher is first created. Keeping this
      // inside the same storage transaction prevents Pending -> Issued/Paid edits
      // from missing GST and prevents a failed journal post from leaving GST alone.
      const gstRows = invoiceVoucher
        ? applyInvoiceToGst(readStoredRowsOrSeed(gstKey, (moduleDemo.gst?.rows ?? []).map(r => [...r])), vals)
        : null;
      const afterInvoice = invoiceVoucher ? [...accRows, invoiceVoucher] : accRows;
      const receiptVoucher = vals[3] === "Paid" ? voucherRowForInvoice(afterInvoice, vals) : null;
      const newVouchers = [invoiceVoucher, receiptVoucher].filter((row): row is string[] => row !== null);
      if (newVouchers.length) {
        const ledRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
        const nextLedger = [...ledRows];
        for (const voucher of newVouchers) {
          const ledgerRow = ledgerRowForVoucher(nextLedger, voucher);
          if (ledgerRow) nextLedger.push(ledgerRow);
        }
        const journalEntries = newVouchers.map(voucher => {
          const mapped = journalEntryForVoucher(voucher);
          return mapped ? createJournalEntry({
            sourceId: mapped.sourceId, sourceModule: "sales", type: mapped.type, date: mapped.date,
            description: mapped.description, lines: mapped.lines,
          }) : null;
        }).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
        try {
          if (journalEntries.length !== newVouchers.length) throw new Error("An invoice voucher could not be mapped to a balanced journal entry.");
          postJournalEntriesWithChanges(window.localStorage, journalEntries, {
            [accountingKey]: JSON.stringify([...afterInvoice, ...(receiptVoucher ? [receiptVoucher] : [])]),
            [ledgerKey]: JSON.stringify(nextLedger),
            ...(gstRows ? { [gstKey]: JSON.stringify(gstRows) } : {}),
          }, "sales.invoice.accounting.sync", vals[0] || "invoice");
        } catch (error) {
          extraNotice = isHindi
            ? ` Accounting posting में समस्या: ${error instanceof Error ? error.message : "कृपया Journal जाँचें"}`
            : ` Accounting posting failed: ${error instanceof Error ? error.message : "Please review the Journal"}`;
        }
      }
    }
    if (page === "invoices" && vals[3] === "Cancelled" && editIdx !== null) {
      const accountingKey = "stonexa-module-accounting-v1";
      const ledgerKey = "stonexa-module-ledger-v1";
      const gstKey = "stonexa-module-gst-v1";
      const accRows = readStoredRowsOrSeed(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
      const invoiceVoucher = accRows.find(row => row[2] === `Sales invoice ${vals[0]}`);
      const receiptVoucher = accRows.find(row => row[2] === `Customer receipt for ${vals[0]}`);
      if (!invoiceVoucher || (localRows[editIdx]?.[3] === "Paid" && !receiptVoucher)) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? localRows[editIdx] : row));
        setNotice(isHindi ? "मूल Invoice/Receipt voucher नहीं मिला। Cancellation नहीं किया गया; पहले Accounting register जाँचें।" : "Original invoice/receipt voucher is missing. Cancellation was not applied; review the Accounting register first.");
        return;
      }
      const reversalDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      const invoiceReversal = salesInvoiceReversalVoucherRowForInvoice(accRows, vals, reversalDate);
      const receiptReversal = localRows[editIdx]?.[3] === "Paid" ? customerReceiptReversalVoucherRowForInvoice(accRows, vals, reversalDate) : null;
      const reversalVouchers = [invoiceReversal, receiptReversal].filter((row): row is string[] => row !== null);
      if (reversalVouchers.length !== (localRows[editIdx]?.[3] === "Paid" ? 2 : 1)) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? localRows[editIdx] : row));
        setNotice(isHindi ? "इस Invoice का reversal पहले से मौजूद है या voucher तैयार नहीं हुआ। Accounting register जाँचें।" : "A reversal already exists or a reversal voucher could not be created. Review the Accounting register.");
        return;
      }
      const journalEntries = reversalVouchers.map(voucher => {
        const mapped = journalEntryForVoucher(voucher);
        return mapped ? createJournalEntry({ sourceId: mapped.sourceId, sourceModule: "sales", type: mapped.type, date: mapped.date, description: mapped.description, lines: mapped.lines }) : null;
      }).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
      const ledRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
      const nextLedger = [...ledRows];
      for (const voucher of reversalVouchers) {
        const ledgerRow = ledgerRowForVoucher(nextLedger, voucher);
        if (ledgerRow) nextLedger.push(ledgerRow);
      }
      const gstRows = readStoredRowsOrSeed(gstKey, (moduleDemo.gst?.rows ?? []).map(r => [...r]));
      const nextGst = applyInvoiceReversalToGst(gstRows, vals, reversalDate);
      try {
        if (journalEntries.length !== reversalVouchers.length) throw new Error("A reversal voucher could not be mapped to a balanced journal entry.");
        postJournalEntriesWithChanges(window.localStorage, journalEntries, {
          [storageKey]: JSON.stringify(localRows.map((row, index) => index === editIdx ? finalVals : row)),
          [accountingKey]: JSON.stringify([...accRows, ...reversalVouchers]),
          [ledgerKey]: JSON.stringify(nextLedger),
          [gstKey]: JSON.stringify(nextGst),
        }, "sales.invoice.cancel.reverse", vals[0] || "invoice");
      } catch (error) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? localRows[editIdx] : row));
        setNotice(isHindi ? `Invoice reversal सेव नहीं हुआ: ${error instanceof Error ? error.message : "Accounting जाँचें"}` : `Invoice reversal was not saved: ${error instanceof Error ? error.message : "review Accounting"}`);
        return;
      }
      logActivity(vals[0] || "invoice", "cancelled and reversed");
      setFormOpen(false);
      setNotice(isHindi ? "Invoice cancel हो गया और Credit Note/Receipt reversal Accounting व GST में दर्ज हो गया।" : "Invoice cancelled; credit note and receipt reversal were posted to Accounting and GST.");
      showToast(isHindi ? "Invoice reversal सेव हो गया।" : "Invoice reversal saved.");
      return;
    }
    if (page === "accounting" && vals[6] === "Reversed" && editIdx !== null) {
      const accountingKey = "stonexa-module-accounting-v1";
      const ledgerKey = "stonexa-module-ledger-v1";
      const accountingRows = readStoredRowsOrSeed(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
      const original = localRows[editIdx];
      const reversalVoucher = accountingReversalVoucherRow(accountingRows, original, new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }));
      if (!reversalVoucher) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? original : row));
        setNotice(isHindi ? "Reversal voucher नहीं बन पाया या पहले से मौजूद है।" : "The reversal voucher could not be created or already exists.");
        return;
      }
      const mapped = journalEntryForVoucher(reversalVoucher);
      if (!mapped) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? original : row));
        setNotice(isHindi ? "Reversal Journal नहीं बना; मूल Voucher अपरिवर्तित रखा गया।" : "The reversal journal could not be created; the original voucher remains unchanged.");
        return;
      }
      const journal = createJournalEntry({ sourceId: mapped.sourceId, sourceModule: mapped.sourceModule, type: mapped.type, date: mapped.date, description: mapped.description, lines: mapped.lines });
      const ledRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
      const ledgerRow = ledgerRowForVoucher(ledRows, reversalVoucher);
      const nextAccountingRows = accountingRows.map(row => row[0] === original[0] ? finalVals : row).concat([reversalVoucher]);
      try {
        postJournalEntriesWithChanges(window.localStorage, [journal], {
          [storageKey]: JSON.stringify(nextAccountingRows),
          [ledgerKey]: JSON.stringify(ledgerRow ? [...ledRows, ledgerRow] : ledRows),
        }, "accounting.voucher.reverse", original[0] || "voucher");
      } catch (error) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? original : row));
        setNotice(isHindi ? `Voucher reversal सेव नहीं हुआ: ${error instanceof Error ? error.message : "Journal जाँचें"}` : `Voucher reversal was not saved: ${error instanceof Error ? error.message : "review the Journal"}`);
        return;
      }
      logActivity(original[0] || "voucher", "reversed");
      setFormOpen(false);
      setNotice(isHindi ? "Voucher reverse हो गया और उल्टी Journal/Ledger entry दर्ज हुई।" : "Voucher reversed and the opposite Journal/Ledger entry was posted.");
      showToast(isHindi ? "Voucher reversal सेव हो गया।" : "Voucher reversal saved.");
      return;
    }
    if (page === "payroll" && vals[5] === "Reversed" && editIdx !== null) {
      const accountingKey = "stonexa-module-accounting-v1";
      const ledgerKey = "stonexa-module-ledger-v1";
      const original = localRows[editIdx];
      const accountingRows = readStoredRowsOrSeed(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
      const period = (original[6] ?? "").trim();
      const originalVoucher = accountingRows.find(row => row[1] === original[0] && row[2] === `Salary payment - ${period}`);
      const originalJournal = originalVoucher ? readJournal(window.localStorage).find(entry => entry.sourceId === originalVoucher[0] && entry.type !== "REVERSAL") : undefined;
      if (!originalVoucher || !originalJournal || !Number.isFinite(Number(originalVoucher[7])) || !Number.isFinite(Number(originalVoucher[8]))) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? original : row));
        setNotice(isHindi ? "मूल Payroll voucher में gross/deduction breakdown या Journal नहीं मिला। सुरक्षित reversal नहीं किया गया।" : "The original payroll voucher's gross/deduction breakdown or journal is missing. No reversal was applied.");
        return;
      }
      const reversalVoucher = payrollReversalVoucherRowForPayroll(accountingRows, originalVoucher, new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }));
      const mapped = reversalVoucher ? journalEntryForVoucher(reversalVoucher) : null;
      if (!reversalVoucher || !mapped) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? original : row));
        setNotice(isHindi ? "Payroll reversal पहले से मौजूद है या balanced Journal नहीं बन पाया।" : "The payroll reversal already exists or a balanced journal could not be created.");
        return;
      }
      const journal = createJournalEntry({ sourceId: mapped.sourceId, sourceModule: mapped.sourceModule, type: mapped.type, date: mapped.date, description: mapped.description, lines: mapped.lines });
      const ledRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
      const ledgerRow = ledgerRowForVoucher(ledRows, reversalVoucher);
      const nextPayrollRows = localRows.map((row, index) => index === editIdx ? finalVals : row);
      try {
        postJournalEntriesWithChanges(window.localStorage, [journal], {
          [storageKey]: JSON.stringify(nextPayrollRows),
          [accountingKey]: JSON.stringify([...accountingRows, reversalVoucher]),
          [ledgerKey]: JSON.stringify(ledgerRow ? [...ledRows, ledgerRow] : ledRows),
        }, "payroll.salary.reverse", original[0] || "payroll");
      } catch (error) {
        setLocalRows(old => old.map((row, index) => index === editIdx ? original : row));
        setNotice(isHindi ? `Payroll reversal सेव नहीं हुआ: ${error instanceof Error ? error.message : "Journal जाँचें"}` : `Payroll reversal was not saved: ${error instanceof Error ? error.message : "review the Journal"}`);
        return;
      }
      logActivity(original[0] || "payroll", "salary payment reversed");
      setFormOpen(false);
      setNotice(isHindi ? "वेतन भुगतान reverse हो गया और उल्टी Journal/Ledger entry दर्ज हुई।" : "Salary payment reversed and the opposite Journal/Ledger entry was posted.");
      showToast(isHindi ? "Payroll reversal सेव हो गया।" : "Payroll reversal saved.");
      return;
    }
    if (page === "payroll" && vals[5] === "Paid") {
      const accountingKey = "stonexa-module-accounting-v1";
      const ledgerKey = "stonexa-module-ledger-v1";
      const accRows = readStoredRowsOrSeed(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
      const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      const voucher = payrollVoucherRowForPayroll(accRows, vals, today);
      if (!voucher) {
        setLocalRows(old => editIdx === null ? old.filter(row => row[0] !== finalVals[0]) : old.map((row, index) => index === editIdx ? localRows[editIdx] : row));
        setNotice(isHindi ? "Payroll voucher नहीं बन पाया। समान वेतन अवधि का duplicate या Gross − Deduction = Net Pay mismatch जाँचें।" : "Payroll voucher was not created. Check for a duplicate pay period or ensure Gross − Deductions = Net Pay.");
        return;
      }
      const mapped = journalEntryForVoucher(voucher);
      if (!mapped) {
        setLocalRows(old => editIdx === null ? old.filter(row => row[0] !== finalVals[0]) : old.map((row, index) => index === editIdx ? localRows[editIdx] : row));
        setNotice(isHindi ? "Payroll journal entry तैयार नहीं हुई; payroll सेव नहीं किया गया।" : "Payroll journal entry could not be created; payroll was not saved.");
        return;
      }
      const journal = createJournalEntry({ sourceId: mapped.sourceId, sourceModule: mapped.sourceModule, type: mapped.type, date: mapped.date, description: mapped.description, lines: mapped.lines });
      const ledRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
      const ledgerRow = ledgerRowForVoucher(ledRows, voucher);
      const nextLedger = ledgerRow ? [...ledRows, ledgerRow] : ledRows;
      const nextPayrollRows = editIdx === null ? [...localRows, finalVals] : localRows.map((row, index) => index === editIdx ? finalVals : row);
      try {
        postJournalEntriesWithChanges(window.localStorage, [journal], {
          [storageKey]: JSON.stringify(nextPayrollRows),
          [accountingKey]: JSON.stringify([...accRows, voucher]),
          [ledgerKey]: JSON.stringify(nextLedger),
        }, "payroll.salary.post", vals[0] || "payroll");
      } catch (error) {
        setLocalRows(old => editIdx === null ? old.filter(row => row[0] !== finalVals[0]) : old.map((row, index) => index === editIdx ? localRows[editIdx] : row));
        setNotice(isHindi ? `Payroll और Accounting सेव नहीं हुए: ${error instanceof Error ? error.message : "Journal जाँचें"}` : `Payroll and Accounting were not saved: ${error instanceof Error ? error.message : "review the Journal"}`);
        return;
      }
    }
    logActivity(vals[0] || page, editIdx === null ? "created" : "edited");
    setFormOpen(false); setNotice((isHindi ? "रिकॉर्ड सेव हो गया।" : "Record saved.") + extraNotice); showToast(isHindi ? "रिकॉर्ड सेव हो गया।" : "Record saved.");
  };
  const removeRow = (idx:number) => {
    if (page === "stockMovements") return;
    if (!canDo(role, page, "delete")) { setNotice(isHindi ? "इस रिकॉर्ड को हटाने की अनुमति नहीं है।" : "This record cannot be deleted with the current permissions."); setConfirmRow(null); return; }
    const lock = moduleAccountingLockReason(page, localRows[idx]);
    if (lock) { setNotice(isHindi ? "इस रिकॉर्ड से accounting या stock posting जुड़ी है। Reversal workflow के बिना इसे delete नहीं कर सकते।" : "This record has an accounting or stock posting. It cannot be deleted without a reversal workflow."); setConfirmRow(null); return; }
    logActivity(localRows[idx]?.[0] || page, "deleted");
    setLocalRows(old => old.filter((_,i) => i !== idx));
    setPageNum(current => Math.max(1, Math.min(current, Math.ceil(Math.max(0, indexed.length - 1) / pageSize) || 1)));
    setConfirmRow(null); setNotice(isHindi ? "रिकॉर्ड हटा दिया गया।" : "Record deleted."); showToast(isHindi ? "रिकॉर्ड हटा दिया गया।" : "Record deleted.");
  };
  
  if (page === "purchase") return <BlockPurchaseWorkspace language={language} role={role} />;
  if (page === "ledger" || page === "supplierBills") return <CreditorLedger language={language} />;
  if (page === "auditLog") return <AuditTrail language={language} />;

  
  const statIcon = (label: string) => { const s = label.toLowerCase(); if (s.includes("pending")) return <Clock size={17}/>; if (/(paid|completed|received|approved)/.test(s)) return <CheckCircle2 size={17}/>; if (/(available|stock|blocks|slabs)/.test(s)) return <Boxes size={17}/>; if (/(orders|jobs|batches)/.test(s)) return <ClipboardList size={17}/>; return <Activity size={17}/>; };
  const YardMap = () => { const locIdx = columns.findIndex(c => /YARD/i.test(c)); if (locIdx < 0 || statusColIdx < 0) return null; const groups = new Map<string, string[][]>(); rows.forEach(r => { const k = String(r[locIdx] ?? "—"); groups.set(k, [...(groups.get(k) ?? []), r]); }); return <div className="yard-map">{[...groups.entries()].map(([loc, rs]) => <div key={loc} className="yard-bay"><b>{loc}</b><div className="yard-chips">{rs.map(r => <span key={String(r[0])} className={`yard-chip ${/available/i.test(String(r[statusColIdx] ?? "")) ? "is-available" : /reserved/i.test(String(r[statusColIdx] ?? "")) ? "is-reserved" : ""}`}>{String(r[0] ?? "")}</span>)}</div></div>)}</div>; };
  return <div className="module-workspace module-print-root" key={page}>
    <PageHeading icon={<Factory size={14}/>} eyebrow={isHindi ? "वर्कस्पेस" : "Workspace"} title={title} subtitle={isHindi ? desc[1] : desc[0]}>{page !== "stockMovements" && <button className="primary-btn" onClick={openAdd} disabled={!canDo(role, page, "add")}>＋ {isHindi ? "नया जोड़ें" : (demo?.action || "Add new")}</button>}</PageHeading>
    <div className="module-stat-grid">{metrics.map((label, i) => <StatCard key={`${page}-${label}`} label={isHindi ? (metricHi[label] || label) : label} icon={statIcon(label)} tone={(["blue", "green", "amber"] as const)[i] ?? "blue"} value={demo ? metricValue(label) : "—"} />)}</div>
    {((page as string) === "purchase" || page === "blockYard") && <section className="module-workflow-guide" aria-label={isHindi ? "कार्य प्रक्रिया" : "Workflow guide"}><div className="module-workflow-guide-head"><div><span className="module-guide-kicker">{isHindi ? "कार्य प्रक्रिया" : "WORKFLOW GUIDE"}</span><h2>{(page as string) === "purchase" ? (isHindi ? "खरीद से ब्लॉक आवक तक" : "Purchase to block inward") : (isHindi ? "ब्लॉक यार्ड नियंत्रण" : "Block yard control")}</h2></div><span className="module-guide-note">{isHindi ? "UI मार्गदर्शन" : "UI guidance"}</span></div><ol>{((page as string) === "purchase" ? (isHindi ? ["PO नंबर और सप्लायर दर्ज करें","ग्रेनाइट प्रकार, मात्रा और लैंडेड लागत भरें","Received होने पर ब्लॉक यार्ड में आवक जाँचें"] : ["Enter PO number and supplier","Add granite type, quantity and landed cost","When marked Received, verify the inward block in Block Yard"]) : (isHindi ? ["हर ब्लॉक का अलग Block ID रखें","माप, वजन और Yard Location अपडेट करें","कटिंग के बाद बचा उपयोगी हिस्सा Remnant के रूप में ट्रैक करें"] : ["Keep a unique Block ID for every block","Maintain dimensions, weight and yard location","Track usable leftover pieces as remnants after cutting"])).map((step,i)=><li key={step}><span>{i+1}</span>{step}</li>)}</ol><p>{(page as string) === "purchase" ? (isHindi ? "केवल Received खरीद से ब्लॉक यार्ड रिकॉर्ड बनता है; In Transit और Pending रिकॉर्ड अभी आवक नहीं हैं।" : "Only purchases marked Received create a Block Yard record; In Transit and Pending are not inward stock.") : (isHindi ? "ब्लॉक की स्थिति बदलने से पहले उसका वर्तमान स्थान और उत्पादन आवंटन जाँचें।" : "Check the current location and production allocation before changing a block's status.")}</p></section>}
    {page === "settings" && <BackupPanel language={language} />}
    {storageWarning && <div className="module-notice" role="alert">{isHindi ? "ब्राउज़र स्टोरेज में बदलाव सेव नहीं हो पाया। जगह खाली करें या डेटा बैकअप लें।" : "Changes could not be saved to browser storage. Free space or export a backup."}</div>}
    {notice && <div className="module-notice" role="status">{notice}</div>}
    <section className="panel module-records"><div className="module-records-head"><div><h2>{isHindi?"रिकॉर्ड":"Records"}</h2><p>{isHindi?`${rows.length} रिकॉर्ड दिखाए जा रहे हैं`:`Showing ${rows.length} records`}</p></div><label className="module-search"><Search size={16}/><input value={query} aria-label={isHindi?"रिकॉर्ड खोजें":"Search records"} onChange={e=>{setQuery(e.target.value); setPageNum(1);}} placeholder={isHindi?"रिकॉर्ड खोजें...":"Search records..."}/></label>{statusColIdx >= 0 && statusOptions.length > 1 && <select className="filter-select" aria-label={isHindi?"स्थिति से छाँटें":"Filter by status"} value={statusFilter} onChange={e=>{setStatusFilter(e.target.value); setPageNum(1);}}><option value="">{isHindi?"सभी स्थितियाँ":"All statuses"}</option>{statusOptions.map(o=><option key={o} value={o}>{o}</option>)}</select>}{dateColIdx >= 0 && dateOptions.length > 1 && <select className="filter-select" aria-label={isHindi?"महीने से छाँटें":"Filter by month"} value={dateFilter} onChange={e=>{setDateFilter(e.target.value); setPageNum(1);}}><option value="">{isHindi?"सभी महीने":"All months"}</option>{dateOptions.map(o=><option key={o} value={o}>{o}</option>)}</select>}<button type="button" className="secondary-btn" onClick={()=>downloadCsv(`stonexa-${page}.csv`, columns, rows)} aria-label={isHindi?"फ़िल्टर किए गए रिकॉर्ड CSV में निर्यात करें":"Export filtered records to CSV"}>{isHindi?"CSV निर्यात":"Export CSV"}</button><button type="button" className="secondary-btn" onClick={printModuleRegister}><Printer size={15}/>{isHindi?"प्रिंट / PDF":"Print / PDF"}</button>{(query || statusFilter || dateFilter) && <button type="button" className="text-link clear-filters-btn" onClick={()=>{setQuery("");setStatusFilter("");setDateFilter("");setPageNum(1);}}>{isHindi?"फ़िल्टर साफ़ करें":"Clear filters"}</button>}</div>
      {page === "productionBatches" && <KanbanBoard columns={[{id:"Pending",title:isHindi?"बाकी":"Pending"},{id:"Running",title:isHindi?"चल रहा":"Running"},{id:"QC",title:"QC"},{id:"Done",title:isHindi?"पूर्ण":"Done"}]} items={rows.map(r => ({ id: String(r[0] ?? ""), title: String(r[0] ?? ""), sub: `${r[2] ?? ""} · ${r[3] ?? ""}`, column: r[statusColIdx] === "Completed" ? "Done" : r[statusColIdx] === "Running" ? "Running" : "Pending" }))}/>}
      {page === "blockYard" && <YardMap/>}
      <div className="module-print-only">
        <h1>{title}</h1>
        <p>{isHindi ? "फ़िल्टर किए गए रिकॉर्ड" : "Filtered register"} · {rows.length} {isHindi ? "रिकॉर्ड" : "records"}</p>
        <table><thead><tr>{columns.map(col=><th key={col}>{isHindi ? (colHi[col] || col) : col}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={`print-${page}-${index}`}>{columns.map((col,j)=><td key={col}>{row[j] ?? "—"}</td>)}</tr>)}{!rows.length && <tr><td colSpan={columns.length}>{isHindi ? "कोई रिकॉर्ड नहीं मिला।" : "No records found."}</td></tr>}</tbody></table>
      </div>
      <DataTable columns={columns.map(c=>({key:c,label:isHindi ? (colHi[c] || c) : c}))} rows={paged} rowKey={([,idx])=>`${page}-${idx}`} cell={([row],j)=>(/GRANITE/i.test(columns[j]) && row[j] && row[j] !== "—") ? <span className="granite-cell"><GraniteSwatch name={row[j]}/>{row[j]}</span> : (columns[j] === "STATUS" || columns[j] === "RESULT") && row[j] ? <StatusBadge value={row[j]}/> : row[j] ?? "—"} actions={([row,idx])=><div className="master-row-actions">{page === "stockMovements" ? <button type="button" onClick={()=>setViewIdx(idx)} aria-label={(isHindi?"देखें":"View")+": "+(row[0] ?? idx)}><Eye size={15}/></button> : confirmRow===idx ? <><span className="master-confirm-text">{isHindi?"हटाएं?":"Delete?"}</span><button type="button" onClick={()=>removeRow(idx)} aria-label={(isHindi?"हटाएं":"Delete")+": "+(row[0] ?? idx)}><Check size={15}/></button><button type="button" onClick={()=>setConfirmRow(null)} aria-label={isHindi?"रद्द करें":"Cancel"}><X size={15}/></button></> : <><button type="button" onClick={()=>setViewIdx(idx)} aria-label={(isHindi?"देखें":"View")+": "+(row[0] ?? idx)}><Eye size={15}/></button>{canDo(role, page, "edit") && <button type="button" onClick={()=>openEdit(idx)} aria-label={(isHindi?"संपादित करें":"Edit")+": "+(row[0] ?? idx)}><Pencil size={15}/></button>}{canDo(role, page, "delete") && <button type="button" onClick={()=>setConfirmRow(idx)} aria-label={(isHindi?"हटाएं":"Delete")+": "+(row[0] ?? idx)}><Trash2 size={15}/></button>}</>}</div>} actionsLabel={isHindi?"एक्शन":"Actions"} empty={<EmptyState title={isHindi?"कोई रिकॉर्ड नहीं मिला।":"No records found."} actionLabel={isHindi?"पहला रिकॉर्ड जोड़ें":"Add first record"} onAction={page !== "stockMovements" && canDo(role, page, "add") ? () => openAdd() : undefined}/> } sortColumn={sortCol} sortDirection={sortDir} onSort={toggleSort} sortTitle={isHindi?"सॉर्ट करें":"Sort"} moreLabel={isHindi?"सभी कॉलम":"Show all columns"} lessLabel={isHindi?"कम कॉलम":"Show fewer columns"}/>
      <div className="module-records-foot"><span>{page === "stockMovements" ? (isHindi ? "यह सूची वास्तविक Inventory Movement लॉग से बनती है।" : "This register is generated from the posted Inventory Movement log.") : (isHindi?"यह सूची केवल UI डेमो डेटा है।":"This list contains UI demo data only.")}</span><span className="page-controls"><label className="page-size-control">{isHindi?"प्रति पृष्ठ":"Rows per page"}<select aria-label={isHindi?"प्रति पृष्ठ रिकॉर्ड":"Rows per page"} value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPageNum(1);}}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label><button type="button" className="text-link" disabled={safePage <= 1} onClick={()=>setPageNum(safePage - 1)}>{isHindi?"पिछला":"Prev"}</button><span>{isHindi?`पृष्ठ ${safePage}/${totalPages}`:`Page ${safePage}/${totalPages}`}</span><button type="button" className="text-link" disabled={safePage >= totalPages} onClick={()=>setPageNum(safePage + 1)}>{isHindi?"अगला":"Next"}</button><span>{isHindi?`कुल मिलान: ${rows.length}`:`${rows.length} matching records`}</span></span></div>
    {formOpen && <Modal title={editIdx===null ? (isHindi?"नया रिकॉर्ड जोड़ें":"Add new record") : (isHindi?"रिकॉर्ड संपादित करें":"Edit record")} description={title} ariaLabel={isHindi?"रिकॉर्ड फॉर्म":"Record form"} closeLabel={isHindi?"बंद करें":"Close"} onClose={()=>setFormOpen(false)} onSubmit={saveForm} onKeyDown={trapTab} footer={<><button type="button" className="secondary-btn" onClick={()=>setFormOpen(false)}>{isHindi?"रद्द करें":"Cancel"}</button><button type="submit" className="primary-btn"><Check size={15}/>{isHindi?"सेव करें":"Save record"}</button></>} footerNote={isHindi?"डेमो डेटा इस ब्राउज़र में सेव होता है; अभी सर्वर से कनेक्ट नहीं है।":"Demo records are stored in this browser only; no server connection yet."}><div className="master-form-grid">{columns.map((col,j)=>{ const baseOpts = page === "stockAdjustment" && col === "ITEM TYPE" ? ["Slab","Block"] : editIdx !== null || col === "STATUS" || (page === "invoices" && col === "PAYMENT MODE") ? colOptions(j) : null;
const opts = baseOpts && page === "sales" && col === "STATUS" && !baseOpts.includes("Dispatched") ? [...baseOpts, "Dispatched"] : baseOpts && page === "invoices" && col === "STATUS" && !baseOpts.includes("Cancelled") ? [...baseOpts, "Cancelled"] : baseOpts && (page === "accounting" || page === "payroll") && col === "STATUS" && !baseOpts.includes("Reversed") ? [...baseOpts, "Reversed"] : baseOpts; const optionalInvoiceField = page === "invoices" && (col === "PAYMENT REF" || ((col === "PAYMENT DATE" || col === "PAYMENT MODE") && formValues[3] !== "Paid")); const required = j === 0 || (page !== "stockAdjustment" && !/NOTES|REMARK|CHECK-IN/i.test(col) && !optionalInvoiceField); return <label key={col} htmlFor={`field-${page}-${j}`}>{isHindi ? (colHi[col] || col) : col}{opts ? <select id={`field-${page}-${j}`} value={formValues[j] ?? ""} onChange={e=>setFormValues(old=>old.map((v,k)=>k===j?e.target.value:v))} required={required} aria-required={required}>{[...new Set([formValues[j] ?? "", ...opts])].filter(Boolean).map(o=><option key={o} value={o}>{o}</option>)}</select> : <input inputMode={/WEIGHT|COST|AMOUNT|QTY|HOURS|RATE/.test(col) ? "decimal" : undefined} autoFocus={j===0} id={`field-${page}-${j}`} placeholder={/DATE/.test(col) ? "27 Dec 2026" : /AMOUNT|COST|RATE|PRICE/.test(col) ? "10000" : /QTY|WEIGHT/.test(col) ? "10" : `e.g. ${col}`} value={formValues[j] ?? ""} onChange={e=>setFormValues(old=>old.map((v,k)=>k===j?e.target.value:v))} required={required} aria-required={required}/>}</label>; })}</div></Modal>}
    {viewIdx !== null && localRows[viewIdx] && <Modal title={localRows[viewIdx][0] ?? "—"} description={title} ariaLabel={isHindi?"रिकॉर्ड विवरण":"Record details"} closeLabel={isHindi?"बंद करें":"Close"} onClose={()=>setViewIdx(null)} footer={<button type="button" className="primary-btn" onClick={()=>setViewIdx(null)}>{isHindi?"ठीक है":"Got it"}</button>}><div className="detail-list">{columns.map((col,j)=><div key={col}><span>{isHindi ? (colHi[col] || col) : col}</span><b>{localRows[viewIdx][j] ?? "—"}</b></div>)}</div>{readActivity(localRows[viewIdx][0] ?? "").length > 0 && <div className="activity-box"><h3>{isHindi ? "गतिविधि" : "Activity"}</h3>{readActivity(localRows[viewIdx][0] ?? "").map((a,i)=><p key={i}>{a.action} · {new Date(a.at).toLocaleString()}</p>)}</div>}</Modal>}
    </section>
  </div>;
}
