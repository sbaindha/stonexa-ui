import DataTable from "./DataTable";
import StatusBadge from "./StatusBadge";
import { useEffect, useState, type FormEvent } from "react";
import { Activity, Check, Eye, Factory, Search, X, Pencil, Trash2,Clock,CheckCircle2,Boxes,ClipboardList, MoreHorizontal } from "lucide-react";
import type { Language, Page, Role } from "../types";
import type { T } from "../copy";
import { PurchaseWorkspace } from "./PurchaseWorkspace";
import Modal from "./Modal";
import { PageHeading, StatCard, GraniteSwatch,EmptyState,KanbanBoard,showToast } from "./ui";
import { isBlank, hasDuplicateValue, isParseableDate, isValidMoney, isPercent, flagInvalid, fieldAt } from "../validation";
import { sanitizeText } from "../security";
import { useDebouncedValue } from "../performance";
import { isNumericTableColumn, isSummableTableColumn, sumTableColumn } from "../tableTotals";
import { isWithinDateRange } from "../tableDateRange";
import { CreditorLedger } from "./CreditorLedger";
import { AuditTrail } from "./AuditTrail";
import { BackupPanel } from "./BackupPanel";
import { journalEntryForVoucher, commitJournalEntryWithChanges, commitStorageTransaction, commitInventoryMovementsWithChanges, type StockTransferSnapshot, type StockAdjustmentSnapshot } from "../erpTransactions";
import { applyPolishingDone, applyQcResult, qcThicknessIssue, normalizeSlabRow, canDo, isDownstreamLockedRecord, isStoredRowsPayload, hasStoredRowsConflict, compareCell, createApproval, createApprovalWithChanges, planSlabDispatch, slabDispatchCriteriaForOrder, dispatchRowForSale, paymentApprovalFor, billRowForPurchase, ledgerRowForVoucher, voucherRowForInvoice, invoiceTaxAmounts, orderRowForQuotation, applyInvoiceToGst, quotationRowForEnquiry, payrollVoucherRowForPayroll, blockCostingComputed, costReconciliationVariance, costingComputed, workerEfficiency, downloadCsv, logActivity, metricValueFor, moduleDemo, readActivity, readStoredRowsOrSeed, stockValuation, upsertRowById, writeStoredRows, yardRowFromPurchase, yardRowPreservingStatus } from "../data";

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
    stockAdjustment:["One existing slab/block per adjustment; only ±1 pc is supported and approval updates its availability.","हर adjustment में एक existing slab/block; केवल ±1 pc मान्य है और approval से availability बदलेगी।"],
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
    "PO NUMBER":"PO नंबर","SUPPLIER":"सप्लायर","MATERIAL":"सामग्री","QUANTITY":"मात्रा","STATUS":"स्थिति","DATE":"तारीख",
    "BLOCK ID":"ब्लॉक ID","GRANITE":"ग्रेनाइट","DIMENSIONS (FT)":"माप (फीट)","WEIGHT":"वजन","YARD LOCATION":"यार्ड लोकेशन",
    "JOB ID":"जॉब ID","SLAB / BATCH":"स्लैब / बैच","POLISHING TYPE":"पॉलिशिंग प्रकार","MACHINE":"मशीन","ASSIGNED TO":"आवंटित",
    "SLAB ID":"स्लैब ID","FINISH / LOCATION":"फिनिश / लोकेशन","DIMENSIONS":"माप","THICKNESS":"मोटाई","QC ID":"QC ID",
    "INSPECTION":"जाँच","INSPECTOR":"निरीक्षक","RESULT":"परिणाम","ORDER ID":"ऑर्डर ID","CUSTOMER":"ग्राहक",
    "ORDER DETAILS":"ऑर्डर विवरण","ORDER QTY":"ऑर्डर मात्रा","VOUCHER":"वाउचर","PARTY / HEAD":"पार्टी / हेड",
    "TRANSACTION":"लेन-देन","AMOUNT":"राशि","TAXABLE AMOUNT (₹)":"कर योग्य राशि (₹)","GST RATE (%)":"GST दर (%)","GST AMOUNT (₹)":"GST राशि (₹)","PAYMENT MODE":"भुगतान तरीका","REPORT ID":"रिपोर्ट ID","REPORT NAME":"रिपोर्ट नाम",
    "PERIOD":"अवधि","KEY METRIC":"मुख्य मेट्रिक","GENERATED BY":"द्वारा बनाया गया","USER ID":"यूजर ID","USER":"यूजर",
    "EMAIL":"ईमेल","ACCESS ROLE":"एक्सेस भूमिका","LAST ACTIVE":"आखिरी सक्रिय","TICKET ID":"टिकट ID",
    "MAINTENANCE TASK":"मेंटेनेंस कार्य","PRIORITY":"प्राथमिकता","SETTING":"सेटिंग","PREFERENCE":"पसंद",
    "CURRENT VALUE":"वर्तमान मान","SCOPE":"दायरा","UPDATED":"अपडेट",
    "REQUIRED SIZE":"ज़रूरी साइज़","SIZE":"साइज़","LOCATION":"लोकेशन","TILE ID":"टाइल ID","QUOTE ID":"कोट ID","ITEM DETAILS":"आइटम विवरण","QTY":"मात्रा","VALID TILL":"तक वैध","INVOICE ID":"इनवॉइस ID","ISSUE DATE":"जारी तिथि","DUE DATE":"देय तिथि","LR NUMBER":"LR नंबर","VEHICLE":"वाहन","DESTINATION":"गंतव्य","ENQUIRY ID":"पूछताछ ID","REQUIREMENT":"आवश्यकता","EMPLOYEE":"कर्मचारी","DEPARTMENT":"विभाग","SHIFT":"शिफ्ट","CHECK-IN":"चेक-इन","EARNINGS":"कमाई","DEDUCTIONS":"कटौती","NET PAY":"शुद्ध वेतन","ACCOUNT HEAD":"खाता हेड","DEBIT (₹)":"डेबिट (₹)","CREDIT (₹)":"क्रेडिट (₹)","BALANCE (₹)":"बैलेंस (₹)","RETURN":"रिटर्न","TAXABLE VALUE":"कर योग्य मूल्य","GST (₹)":"GST (₹)","ROLE":"भूमिका","ACCESS LEVEL":"एक्सेस स्तर","MODULES":"मॉड्यूल","USERS":"यूजर","TIME":"समय","ACTION":"कार्रवाई","COMPANY":"कंपनी","BRANCH":"शाखा","CITY":"शहर","TYPE":"प्रकार","ITEM":"आइटम","CATEGORY":"श्रेणी","UNIT":"इकाई","STOCK":"स्टॉक","REORDER LEVEL":"रीऑर्डर स्तर","BLOCK":"ब्लॉक","PLANNED OUTPUT":"आउटपुट योजना","SCHEDULED":"निर्धारित","PRODUCTION COST (₹)":"उत्पादन लागत (₹)","COST / SQ.FT":"लागत / वर्ग फुट","REVENUE (₹)":"आय (₹)","PROFIT (₹)":"लाभ (₹)","ORDER NO":"ऑर्डर नंबर","SALES ORDER":"सेल्स ऑर्डर","TARGET THICKNESS":"लक्षित मोटाई","PLANNED QTY":"योजित मात्रा","TXN ID":"लेन-देन आईडी","FROM":"से","TO":"तक","POLISH":"पॉलिश","COST (₹)":"लागत (₹)","RATE (₹/SQ.FT)":"दर (₹/वर्ग फुट)","BLOCK COST (₹)":"ब्लॉक लागत (₹)","CUTTING (₹)":"कटिंग (₹)","POLISHING (₹)":"पॉलिशिंग (₹)","SOURCE BLOCK":"मूल ब्लॉक","BATCH":"बैच","TRANSFER ID":"ट्रांसफर ID","SLAB / BLOCK":"स्लैब / ब्लॉक","FROM LOCATION":"से लोकेशन","TO LOCATION":"तक लोकेशन","APPROVAL":"अनुमोदन","PRODUCT":"प्रोडक्ट","PURCHASE (₹)":"खरीद (₹)","FREIGHT (₹)":"भाड़ा (₹)","LOADING (₹)":"लोडिंग (₹)","ELECTRICITY & CONSUMABLES (₹)":"बिजली व उपभोग (₹)","OTHER (₹)":"अन्य (₹)","TOTAL COST (₹)":"कुल लागत (₹)","AREA (SQ.FT)":"क्षेत्र (वर्ग फुट)","BILL NO":"बिल नंबर","BILL DATE":"बिल तारीख","WORKER":"वर्कर","SLABS TODAY":"आज के स्लैब","TARGET":"लक्ष्य","EFFICIENCY":"दक्षता","BRANCH CODE":"ब्रांच कोड","BRANCH NAME":"ब्रांच नाम","BATCH ID":"बैच ID","PROCESS":"प्रक्रिया","START DATE":"शुरू तारीख","SLABS":"स्लैब","OPERATIONS":"ऑपरेशन","PLAN ID":"प्लान ID","BLOCK DIMENSIONS":"ब्लॉक माप","KERF (MM)":"कर्फ़ (mm)","DIRECTION":"दिशा","PLANNED CUTS":"योजित कट","EXPECTED QTY":"अपेक्षित मात्रा","EXPECTED OUTPUT":"अपेक्षित आउटपुट","EXPECTED WASTE":"अपेक्षित वेस्ट","ENTRY ID":"एंट्री ID","START TIME":"शुरू समय","END TIME":"समाप्त समय","ACTUAL BLADES":"वास्तविक ब्लेड","SLABS MADE":"बने स्लैब","DOWNTIME":"डाउनटाइम","POWER (UNITS)":"बिजली (यूनिट)","SUPERVISOR":"सुपरवाइजर","REMARKS":"टिप्पणी","VOLUME (CFT)":"आयतन (घन फुट)","WEIGHT (KG)":"वजन (kg)","OUTPUT":"आउटपुट","FINISH":"फिनिश","LOCATION ID":"लोकेशन ID","NAME":"नाम","PARENT":"मूल स्थान","CAPACITY":"क्षमता","ADJ ID":"समायोजन ID","REASON":"कारण","QTY CHANGE":"मात्रा बदलाव","ALLOCATED (₹)":"आवंटित लागत (₹)","ACTUAL (₹)":"वास्तविक (₹)","VARIANCE (₹)":"अंतर (₹)","SURFACE QUALITY":"सतह गुणवत्ता","CRACK":"दरार","COLOUR VARIATION":"रंग विविधता","PATCH":"पैच","ACTUAL THICKNESS":"वास्तविक मोटाई","DIMENSION":"माप","POLISH QUALITY":"पॉलिश गुणवत्ता","EDGE CONDITION":"किनारा स्थिति","LABOUR COST (₹)":"श्रम लागत (₹)","MACHINE COST (₹)":"मशीन लागत (₹)","CONSUMABLES":"उपभोग सामग्री",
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
  const [savedFilters] = useState(() => { try { const r = JSON.parse(localStorage.getItem(`stonexa-filters-${page}-v1`) ?? "null") as { q?: unknown; s?: unknown; d?: unknown; from?: unknown; to?: unknown } | null; return { q: typeof r?.q === "string" ? r.q : "", s: typeof r?.s === "string" ? r.s : "", d: typeof r?.d === "string" ? r.d : "", from: typeof r?.from === "string" ? r.from : "", to: typeof r?.to === "string" ? r.to : "" }; } catch { return { q: "", s: "", d: "", from: "", to: "" }; } });
  const [query,setQuery] = useState(savedFilters.q);
  const debouncedQuery = useDebouncedValue(query);
  const [notice,setNotice] = useState("");
  const storageKey = `stonexa-module-${page}-v1`;
  const [localRows,setLocalRows] = useState<string[][]>(() => readStoredRowsOrSeed(storageKey, (demo?.rows || []).map(r => [...r])));
  const [storageWarning, setStorageWarning] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) return false;
      const parsed: unknown = JSON.parse(raw);
      return !isStoredRowsPayload(parsed);
    } catch { return true; }
  });
  const [storageBaseline, setStorageBaseline] = useState<string | null>(() => {
    try { return localStorage.getItem(storageKey); } catch { return null; }
  });
  const [storageConflict, setStorageConflict] = useState(false);
  useEffect(() => {
    if (storageWarning || storageConflict) return;
    try {
      const current = localStorage.getItem(storageKey);
      const serialized = JSON.stringify(localRows);
      if (current === serialized) { if (storageBaseline !== current) setStorageBaseline(current); return; }
      if (hasStoredRowsConflict(current, storageBaseline, localRows)) { setStorageConflict(true); return; }
      if (!writeStoredRows(storageKey, localRows)) { setStorageWarning(true); return; }
      setStorageBaseline(serialized);
    } catch { setStorageWarning(true); }
  }, [localRows, storageKey, storageWarning, storageConflict, storageBaseline]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey && event.newValue !== JSON.stringify(localRows)) setStorageConflict(true);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey, localRows]);
  const columns = demo?.columns || ["ID","NAME","DETAILS","STATUS"];
  const [statusFilter,setStatusFilter] = useState(savedFilters.s);
  const [viewIdx,setViewIdx] = useState<number|null>(null);
  const [dateFilter,setDateFilter] = useState(savedFilters.d);
  const [dateFrom,setDateFrom] = useState(savedFilters.from);
  const [dateTo,setDateTo] = useState(savedFilters.to);
  const [sortCol,setSortCol] = useState<number|null>(null);
  const [sortDir,setSortDir] = useState(1);
  const [pageNum,setPageNum] = useState(1);
  const [pageSize,setPageSize] = useState(10);
  const toggleSort = (j:number) => { if (sortCol === j) setSortDir(d => -d); else { setSortCol(j); setSortDir(1); } };
  const statusColIdx = (() => { const s = columns.findIndex(c => c === "STATUS" || c === "RESULT"); if (s >= 0) return s; const to = columns.indexOf("TO"); return to >= 0 ? to : columns.indexOf("FROM"); })();
  const statusOptions = statusColIdx >= 0 ? [...new Set(localRows.map(r => r[statusColIdx] ?? "").filter(Boolean))].sort() : [];
  const colOptions = (j:number) => { const vals = [...new Set(localRows.map(r => r[j] ?? "").filter(Boolean))]; return vals.length >= 1 && vals.length <= 6 ? vals : null; };
  const dateColIdx = columns.findIndex(c => c === "DATE");
  const monthOf = (v: string) => { const parts = v.trim().split(/\s+/); return parts.length > 1 ? parts.slice(1).join(" ") : v; };
  const dateOptions = dateColIdx >= 0 ? [...new Set(localRows.map(r => monthOf(r[dateColIdx] ?? "")).filter(Boolean))].sort() : [];
  const dateRangeValid = !dateFrom || !dateTo || dateFrom <= dateTo;
  const indexedRaw = localRows.map((r,i) => [r,i] as const).filter(([r]) => r.join(" ").toLowerCase().includes(debouncedQuery.toLowerCase()) && (!statusFilter || statusColIdx < 0 || (r[statusColIdx] ?? "") === statusFilter) && (!dateFilter || dateColIdx < 0 || monthOf(r[dateColIdx] ?? "") === dateFilter) && dateRangeValid && (dateColIdx < 0 || isWithinDateRange(r[dateColIdx] ?? "", dateFrom, dateTo)));
  const indexed = sortCol !== null ? [...indexedRaw].sort((a,b) => compareCell(a[0][sortCol] ?? "", b[0][sortCol] ?? "") * sortDir) : indexedRaw;
  const totalPages = Math.max(1, Math.ceil(indexed.length / pageSize));
  const safePage = Math.min(pageNum, totalPages);
  const paged = indexed.slice((safePage - 1) * pageSize, safePage * pageSize);
  const rows = indexed.map(([r]) => r);
  useEffect(()=>{ try { localStorage.setItem(`stonexa-filters-${page}-v1`, JSON.stringify({ q: query, s: statusFilter, d: dateFilter, from: dateFrom, to: dateTo })); } catch { /* storage unavailable */ } },[page,query,statusFilter,dateFilter,dateFrom,dateTo]);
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
  const trapTab = (e:{key:string;shiftKey:boolean;preventDefault:()=>void;currentTarget:HTMLFormElement}) => {
    if (e.key !== "Tab") return;
    const els = [...e.currentTarget.querySelectorAll<HTMLElement>("a[href],button,input:not([type='hidden']),select,textarea,[tabindex]:not([tabindex='-1'])")]
      .filter(el =>
        !el.hasAttribute("disabled") &&
        el.getAttribute("aria-disabled") !== "true" &&
        el.getAttribute("aria-hidden") !== "true" &&
        !el.closest("[hidden],[inert]") &&
        el.getClientRects().length > 0
      );
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const openAdd = () => { if (!canDo(role, page, "add")) return; setEditIdx(null); setFormValues(columns.map((_, index) => page === "stockTransfer" && index >= 6 ? "Pending" : page === "stockAdjustment" && index === 5 ? "Pending" : "")); setFormOpen(true); };
  const openEdit = (idx:number) => { if (!canDo(role, page, "edit")) return; setEditIdx(idx); setFormValues(columns.map((_,j) => localRows[idx]?.[j] ?? "")); setFormOpen(true); };
  const saveForm = (e:FormEvent) => {
    e.preventDefault();
    if (storageWarning || storageConflict) { setNotice(isHindi ? "Storage recovery या दूसरे tab का conflict बाकी है। पहले latest data reload करें; कोई बदलाव सेव नहीं किया गया।" : "Storage recovery or a change from another tab is pending. Reload the latest data before editing; no changes were saved."); return; }
    if (!canDo(role, page, editIdx === null ? "add" : "edit")) { setNotice(isHindi ? "इस कार्रवाई की अनुमति नहीं है।" : "You do not have permission to perform this action."); return; }
    const vals = formValues.map(v => sanitizeText(v));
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
    if (page === "stockTransfer") {
      const previousTransfer = editIdx === null ? undefined : localRows[editIdx];
      if (previousTransfer && previousTransfer[6] !== "Pending") {
        setNotice(isHindi ? "Approved/Rejected transfer रिकॉर्ड लॉक है।" : "Approved or rejected transfer records are locked.");
        return;
      }
      const transferVals = [...finalVals];
      transferVals[1] = (transferVals[1] ?? "").toLocaleUpperCase();
      if (editIdx === null) transferVals[6] = "Pending";
      transferVals[7] = "Pending";
      if (transferVals[6] !== "Pending") {
        setNotice(isHindi ? "नया Stock Transfer पहले Pending approval के रूप में सेव करें।" : "A new stock transfer must be submitted as Pending for approval.");
        return;
      }
      const snapshot: StockTransferSnapshot = {
        transferId: transferVals[0] ?? "",
        itemId: transferVals[1] ?? "",
        from: transferVals[2] ?? "",
        to: transferVals[3] ?? "",
        date: transferVals[4] ?? "",
        user: transferVals[5] ?? "",
      };
      if (!snapshot.transferId || !snapshot.itemId || !snapshot.from || !snapshot.to || !snapshot.date || !snapshot.user || snapshot.from.trim() === snapshot.to.trim() || !/^(SLB-|BLK-)/i.test(snapshot.itemId)) {
        setNotice(isHindi ? "Valid SLB/BLK ID, source/destination, date और user दर्ज करें।" : "Enter a valid SLB/BLK ID, source, different destination, date and user.");
        return;
      }
      const nextTransferRows = editIdx === null ? [...localRows, transferVals] : localRows.map((row, index) => index === editIdx ? transferVals : row);
      const detail = `Transfer ${snapshot.itemId} from ${snapshot.from} to ${snapshot.to}`;
      if (!createApprovalWithChanges("Stock transfer", snapshot.transferId, detail, { [storageKey]: JSON.stringify(nextTransferRows) }, undefined, snapshot)) {
        setNotice(isHindi ? "Transfer और approval एक साथ सेव नहीं हुए। कोई बदलाव लागू नहीं हुआ।" : "Transfer and approval could not be saved together. No changes were applied.");
        return;
      }
      setLocalRows(nextTransferRows);
      logActivity(snapshot.transferId, editIdx === null ? "stock transfer requested" : "stock transfer request updated");
      setFormOpen(false);
      setNotice(isHindi ? "Stock Transfer approval के लिए भेजा गया।" : "Stock transfer submitted for approval.");
      showToast(isHindi ? "Transfer approval भेजा।" : "Transfer submitted for approval.");
      return;
    }
    if (page === "stockAdjustment") {
      const previousAdjustment = editIdx === null ? undefined : localRows[editIdx];
      if (previousAdjustment && ["Approved", "Rejected", "Posted"].includes(previousAdjustment[5] ?? "")) {
        setNotice(isHindi ? "Approved/Rejected adjustment रिकॉर्ड लॉक है।" : "Approved or rejected adjustment records are locked.");
        return;
      }
      const adjustmentVals = [...finalVals];
      adjustmentVals[2] = (adjustmentVals[2] ?? "").toLocaleUpperCase();
      adjustmentVals[5] = "Pending";
      const quantityMatch = (adjustmentVals[4] ?? "").trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(?:pc|pcs|piece|pieces)?$/i);
      const quantityChange = quantityMatch ? Number(quantityMatch[1]) : NaN;
      if (!adjustmentVals[0] || !/^(SLB-|BLK-)/i.test(adjustmentVals[2] ?? "") || !adjustmentVals[3] || !Number.isFinite(quantityChange) || Math.abs(quantityChange) !== 1) {
        setNotice(isHindi ? "एक existing SLB/BLK ID, reason और exactly +1 pc या -1 pc दर्ज करें।" : "Enter one existing SLB/BLK ID, a reason and exactly +1 pc or -1 pc.");
        return;
      }
      const snapshot: StockAdjustmentSnapshot = {
        adjustmentId: adjustmentVals[0],
        itemId: adjustmentVals[2],
        reason: adjustmentVals[3],
        quantityChange,
        unit: "pc",
        date: adjustmentVals[1] ?? "",
      };
      if (!snapshot.date) {
        setNotice(isHindi ? "Adjustment date जरूरी है।" : "Adjustment date is required.");
        return;
      }
      const nextAdjustmentRows = editIdx === null ? [...localRows, adjustmentVals] : localRows.map((row, index) => index === editIdx ? adjustmentVals : row);
      const detail = `Adjust ${snapshot.itemId} by ${snapshot.quantityChange > 0 ? "+" : ""}${snapshot.quantityChange} pc · ${snapshot.reason}`;
      if (!createApprovalWithChanges("Stock adjustment", snapshot.adjustmentId, detail, { [storageKey]: JSON.stringify(nextAdjustmentRows) }, undefined, undefined, snapshot)) {
        setNotice(isHindi ? "Adjustment और approval एक साथ सेव नहीं हुए। कोई बदलाव लागू नहीं हुआ।" : "Adjustment and approval could not be saved together. No changes were applied.");
        return;
      }
      setLocalRows(nextAdjustmentRows);
      logActivity(snapshot.adjustmentId, editIdx === null ? "stock adjustment requested" : "stock adjustment request updated");
      setFormOpen(false);
      setNotice(isHindi ? "Stock adjustment approval के लिए भेजा गया। केवल Available item को -1 pc किया जा सकता है; +1 pc पहले Adjusted Out item को restore करेगा।" : "Stock adjustment submitted for approval. -1 pc applies only to Available items; +1 pc restores an item previously marked Adjusted Out.");
      showToast(isHindi ? "Adjustment approval भेजा।" : "Adjustment submitted for approval.");
      return;
    }
    if (page === "invoices") {
      const previousInvoice = editIdx === null ? undefined : localRows[editIdx];
      const previousStatus = previousInvoice?.[3] ?? "";
      if (previousStatus === "Paid") {
        setNotice(isHindi ? "Paid invoice लॉक है। सुधार के लिए receipt reversal और credit note प्रक्रिया अपनाएँ।" : "Paid invoices are locked. Use receipt reversal and a credit-note process for corrections.");
        return;
      }
      if (previousStatus === "Issued" && vals[3] !== "Paid") {
        setNotice(isHindi ? "Issued invoice के विवरण लॉक हैं। केवल payment status को Paid किया जा सकता है।" : "Issued invoice details are locked. Only the payment status can be changed to Paid.");
        return;
      }
      if (previousStatus === "Issued" && vals[3] === "Paid") {
        const immutableFields = [0, 1, 2, 4, 6, 7];
        if (immutableFields.some(index => (vals[index] ?? "") !== (previousInvoice?.[index] ?? ""))) {
          setNotice(isHindi ? "Issued invoice की customer, taxable amount, date और GST details नहीं बदल सकते।" : "Customer, taxable amount, date and GST details cannot be changed while collecting payment for an issued invoice.");
          return;
        }
      }
      if (vals[3] === "Issued" || vals[3] === "Paid") {
        const legacyInvoice = Boolean(previousInvoice && previousInvoice.length <= 6 && !(vals[6] ?? "").trim() && !(vals[7] ?? "").trim());
        const invoiceForPosting = legacyInvoice ? vals.slice(0, 6) : vals;
        const tax = invoiceTaxAmounts(invoiceForPosting);
        if (!tax) {
          setNotice(isHindi ? "Invoice के लिए valid GST Rate (0–100%) और non-negative GST Amount दर्ज करें।" : "Enter a valid invoice GST rate (0–100%) and a non-negative manual GST amount if supplied.");
          return;
        }
        const nextInvoiceRows = editIdx === null ? [...localRows, finalVals] : localRows.map((row, index) => index === editIdx ? finalVals : row);
        const gstKey = "stonexa-module-gst-v1";
        const gstRows = readStoredRowsOrSeed(gstKey, (moduleDemo.gst?.rows ?? []).map(r => [...r]));
        const nextGstRows = previousStatus === "Issued" ? gstRows : applyInvoiceToGst(gstRows, invoiceForPosting);
        if (previousStatus !== "Issued" && JSON.stringify(nextGstRows) === JSON.stringify(gstRows)) {
          setNotice(isHindi ? "Invoice date या GST period invalid/closed है। GST और invoice पोस्ट नहीं किए गए।" : "The invoice date is invalid or its GST period is closed. The invoice was not posted.");
          return;
        }
        try {
          if (vals[3] === "Paid") {
            const accountingKey = "stonexa-module-accounting-v1";
            const accountingRows = readStoredRowsOrSeed(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
            const receipt = voucherRowForInvoice(accountingRows, invoiceForPosting);
            const ledgerKey = "stonexa-module-ledger-v1";
            const ledgerRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
            const ledgerRow = receipt ? ledgerRowForVoucher(ledgerRows, receipt) : null;
            const journal = receipt ? journalEntryForVoucher(receipt) : null;
            if (!receipt || !ledgerRow || !journal) throw new Error("Receipt voucher or balanced journal could not be created; check duplicate invoice payment and amount.");
            const result = commitJournalEntryWithChanges(window.localStorage, {
              [storageKey]: JSON.stringify(nextInvoiceRows),
              [gstKey]: JSON.stringify(nextGstRows),
              [accountingKey]: JSON.stringify([...accountingRows, receipt]),
              [ledgerKey]: JSON.stringify([...ledgerRows, ledgerRow]),
            }, journal);
            if (!result.ok) throw new Error("Duplicate journal posting for this invoice.");
          } else {
            commitStorageTransaction(window.localStorage, {
              [storageKey]: JSON.stringify(nextInvoiceRows),
              [gstKey]: JSON.stringify(nextGstRows),
            }, "invoice.issue-and-gst.save", vals[0]);
          }
        } catch (error) {
          setNotice((isHindi ? "Invoice, GST, Receipt और Ledger एक साथ सेव नहीं हुए। " : "Invoice, GST, receipt and ledger could not be saved together. ") + (error instanceof Error ? error.message : ""));
          return;
        }
        setLocalRows(nextInvoiceRows);
        logActivity(vals[0] || page, vals[3] === "Paid" ? "invoice paid and posted" : "invoice issued and GST posted");
        setFormOpen(false);
        setNotice(vals[3] === "Paid"
          ? (isHindi ? "Invoice, GST, Receipt, Ledger और Journal पोस्ट हुए।" : "Invoice, GST, receipt, ledger and journal posted.")
          : (isHindi ? "Invoice और GST return में taxable value/GST पोस्ट हुए।" : "Invoice taxable value and GST were posted to the GST return."));
        showToast(vals[3] === "Paid" ? (isHindi ? "Invoice paid." : "Invoice paid.") : (isHindi ? "Invoice जारी हुआ।" : "Invoice issued."));
        return;
      }
    }
    if (page === "accounting") {
      const previousVoucher = editIdx === null ? undefined : localRows[editIdx];
      if (previousVoucher?.[6] === "Posted") {
        setNotice(isHindi ? "Posted voucher लॉक है। बदलाव के लिए पहले नियंत्रित reversal करें।" : "Posted vouchers are locked. Create a controlled reversal before changing them.");
        return;
      }
      if ((vals[6] ?? "").toLocaleLowerCase() === "posted") {
        const nextAccountingRows = editIdx === null ? [...localRows, finalVals] : localRows.map((row, index) => index === editIdx ? finalVals : row);
        const ledgerKey = "stonexa-module-ledger-v1";
        const ledgerRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
        const ledgerRow = ledgerRowForVoucher(ledgerRows, vals);
        const journal = journalEntryForVoucher(vals);
        if (!ledgerRow || !journal) {
          setNotice(isHindi ? "Voucher का Ledger/Journal नहीं बन पाया। Voucher Posted नहीं किया गया।" : "A valid ledger row and balanced journal could not be created. The voucher was not posted.");
          return;
        }
        try {
          const result = commitJournalEntryWithChanges(window.localStorage, {
            [storageKey]: JSON.stringify(nextAccountingRows),
            [ledgerKey]: JSON.stringify([...ledgerRows, ledgerRow]),
          }, journal);
          if (!result.ok) throw new Error("Duplicate journal posting for this voucher.");
        } catch (error) {
          setNotice((isHindi ? "Voucher, Ledger और Journal एक साथ सेव नहीं हुए। " : "Voucher, Ledger and Journal could not be saved together. ") + (error instanceof Error ? error.message : ""));
          return;
        }
        setLocalRows(nextAccountingRows);
        const approval = paymentApprovalFor(vals);
        const approvalSaved = approval ? createApproval(approval.type, approval.entity, approval.detail) : true;
        logActivity(vals[0] || page, editIdx === null ? "voucher posted" : "voucher posted from pending");
        setFormOpen(false);
        setNotice((isHindi ? "Voucher, Ledger और Journal सफलतापूर्वक पोस्ट हुए।" : "Voucher, Ledger and Journal posted successfully.") + (!approvalSaved ? (isHindi ? " Payment approval सेव नहीं हुआ; Approvals जाँचें।" : " Payment approval could not be saved; review Approvals.") : ""));
        showToast(isHindi ? "Voucher पोस्ट हुआ।" : "Voucher posted.");
        return;
      }
    }
    if (page === "payroll") {
      const previousPayroll = editIdx === null ? undefined : localRows[editIdx];
      if (previousPayroll?.[5] === "Paid") {
        setNotice(isHindi ? "Paid payroll रिकॉर्ड लॉक है। सुधार के लिए पहले नियंत्रित reversal करें।" : "Paid payroll records are locked. Create a controlled reversal before changing them.");
        return;
      }
      if ((vals[5] ?? "").toLocaleLowerCase() === "paid") {
        const nextPayrollRows = editIdx === null ? [...localRows, finalVals] : localRows.map((row, index) => index === editIdx ? finalVals : row);
        const accountingKey = "stonexa-module-accounting-v1";
        const accountingRows = readStoredRowsOrSeed(accountingKey, (moduleDemo.accounting?.rows ?? []).map(r => [...r]));
        const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
        const voucher = payrollVoucherRowForPayroll(accountingRows, vals, today);
        if (!voucher) {
          setNotice(isHindi ? "इस कर्मचारी के लिए इस माह का Payroll voucher पहले से है या Net Pay अमान्य है।" : "A payroll voucher already exists for this employee this month, or Net Pay is invalid.");
          return;
        }
        const ledgerKey = "stonexa-module-ledger-v1";
        const ledgerRows = readStoredRowsOrSeed(ledgerKey, (moduleDemo.ledger?.rows ?? []).map(r => [...r]));
        const ledgerRow = ledgerRowForVoucher(ledgerRows, voucher);
        const journal = journalEntryForVoucher(voucher);
        if (!ledgerRow || !journal) {
          setNotice(isHindi ? "Payroll का Ledger/Journal नहीं बन पाया। Payment पोस्ट नहीं हुआ।" : "A valid payroll ledger row and balanced journal could not be created. Payment was not posted.");
          return;
        }
        try {
          const result = commitJournalEntryWithChanges(window.localStorage, {
            [storageKey]: JSON.stringify(nextPayrollRows),
            [accountingKey]: JSON.stringify([...accountingRows, voucher]),
            [ledgerKey]: JSON.stringify([...ledgerRows, ledgerRow]),
          }, journal);
          if (!result.ok) throw new Error("Duplicate payroll journal posting.");
        } catch (error) {
          setNotice((isHindi ? "Payroll, Voucher, Ledger और Journal एक साथ सेव नहीं हुए। " : "Payroll, Voucher, Ledger and Journal could not be saved together. ") + (error instanceof Error ? error.message : ""));
          return;
        }
        setLocalRows(nextPayrollRows);
        const approval = paymentApprovalFor(voucher);
        const approvalSaved = approval ? createApproval(approval.type, approval.entity, approval.detail) : true;
        logActivity(vals[0] || page, editIdx === null ? "payroll paid" : "payroll payment posted");
        setFormOpen(false);
        setNotice((isHindi ? "Payroll और संबंधित Voucher, Ledger, Journal पोस्ट हुए।" : "Payroll and its Voucher, Ledger and Journal were posted.") + (!approvalSaved ? (isHindi ? " Payment approval सेव नहीं हुआ; Approvals जाँचें।" : " Payment approval could not be saved; review Approvals.") : ""));
        showToast(isHindi ? "Payroll payment पोस्ट हुआ।" : "Payroll payment posted.");
        return;
      }
    }
    if (page === "sales") {
      const previousSale = editIdx === null ? undefined : localRows[editIdx];
      if (previousSale?.[4] === "Dispatched") {
        setNotice(isHindi ? "Dispatched बिक्री रिकॉर्ड लॉक है। स्टॉक वापसी/रिवर्सल प्रक्रिया से ही बदलाव करें।" : "Dispatched sales records are locked. Use a stock return/reversal process to change them.");
        return;
      }
      if (vals[4] === "Dispatched") {
        const qty = parseFloat((vals[3] ?? "").replace(/[^0-9.-]/g, ""));
        if (!Number.isFinite(qty) || qty <= 0) {
          setNotice(isHindi ? "डिस्पैच के लिए सकारात्मक वर्ग फुट मात्रा दर्ज करें।" : "Enter a positive square-foot quantity for dispatch.");
          return;
        }
            const invKey = "stonexa-module-slabInventory-v1";
        const invRows = readStoredRowsOrSeed(invKey, (moduleDemo.slabInventory?.rows ?? []).map(r => [...r]));
        const criteria = slabDispatchCriteriaForOrder(vals[2] ?? "", invRows);
        if (!criteria) {
          setNotice(isHindi ? "Order Details में Inventory से मेल खाने वाला एक Granite नाम दर्ज करें।" : "Order Details must identify exactly one granite type present in inventory.");
          return;
        }
        const plan = planSlabDispatch(invRows, qty, criteria);
        if (!plan.valid) {
          setNotice(isHindi
            ? `Saleable slab stock पर्याप्त नहीं है। माँगी गई मात्रा ${qty.toFixed(2)} sq.ft, उपलब्ध ${plan.availableArea.toFixed(2)} sq.ft।`
            : `Insufficient saleable slab stock. Requested ${qty.toFixed(2)} sq.ft; available ${plan.availableArea.toFixed(2)} sq.ft.`);
          return;
        }
        if (plan.dispatchedArea > qty + 0.005 && !window.confirm(isHindi
          ? `पूरे स्लैब भेजने पर ${plan.dispatchedArea.toFixed(2)} sq.ft डिस्पैच होंगे, जो माँगी गई मात्रा ${qty.toFixed(2)} sq.ft से अधिक हैं। जारी रखें?`
          : `Whole slabs will dispatch ${plan.dispatchedArea.toFixed(2)} sq.ft, exceeding the requested ${qty.toFixed(2)} sq.ft. Continue?`)) return;
        const dispKey = "stonexa-module-dispatch-v1";
        const dispRows = readStoredRowsOrSeed(dispKey, (moduleDemo.dispatch?.rows ?? []).map(r => [...r]));
        const dispatchRow = dispatchRowForSale(dispRows, vals[0] ?? "", vals[1] ?? "", vals[5] ?? "");
        if (!dispatchRow) {
          setNotice(isHindi ? "इस ग्राहक का एक Pending Dispatch पहले से है या ग्राहक नाम खाली है। पहले उसे पूरा करें।" : "This customer already has a pending dispatch or the customer name is missing. Complete it first.");
          return;
        }
        const nextSalesRows = editIdx === null ? [...localRows, finalVals] : localRows.map((row, index) => index === editIdx ? finalVals : row);
        try {
          commitInventoryMovementsWithChanges(window.localStorage, {
            [storageKey]: JSON.stringify(nextSalesRows),
            [invKey]: JSON.stringify(plan.rows),
            [dispKey]: JSON.stringify([...dispRows, dispatchRow]),
          }, plan.dispatchedItems.map(item => ({
            sourceId: vals[0],
            itemId: item.slabId,
            movement: "OUT" as const,
            quantity: item.areaSqFt,
            unit: "sqft",
            reason: `Sales dispatch to ${vals[1] ?? "customer"}; requested ${qty.toFixed(2)} sq.ft`,
          })));
        } catch (error) {
          setNotice((isHindi ? "Sales, Dispatch और Inventory एक साथ सेव नहीं हुए। " : "Sales, Dispatch and Inventory could not be saved together. ") + (error instanceof Error ? error.message : (isHindi ? "रिकॉर्ड की जाँच करें।" : "Review the records.")));
          return;
        }
        setLocalRows(nextSalesRows);
        logActivity(vals[0] || page, editIdx === null ? "created and dispatched" : "updated and dispatched");
        setFormOpen(false);
        setNotice(isHindi
          ? `डिस्पैच सेव हुआ: ${plan.dispatchedArea.toFixed(2)} sq.ft वास्तविक स्लैब क्षेत्र स्टॉक से घटाया गया।`
          : `Dispatch saved: ${plan.dispatchedArea.toFixed(2)} sq.ft actual slab area deducted from stock.`);
        showToast(isHindi ? "डिस्पैच सेव हो गया।" : "Dispatch saved.");
        return;
      }
    }
    if (page === "quality") {
      const previousQc = editIdx === null ? undefined : localRows[editIdx];
      const previousResultFinal = /^(Approved|Passed|Pass|Rework|Rejected)$/i.test(previousQc?.[4] ?? "");
      if (previousResultFinal && (vals[0] !== previousQc?.[0] || vals[1] !== previousQc?.[1] || !/^(Approved|Passed|Pass|Rework|Rejected)$/i.test(vals[4] ?? ""))) {
        setNotice(isHindi ? "Final QC रिकॉर्ड का ID/Slab ID नहीं बदल सकते और उसे Pending में वापस नहीं कर सकते। Reinspection के लिए नया QC रिकॉर्ड बनाएँ।" : "A final QC record's ID and slab ID are locked and it cannot be reset to Pending. Create a new inspection for reinspection.");
        return;
      }
    }
    if (page === "quality" && /^(Approved|Passed|Pass|Rework|Rejected)$/i.test(vals[4] ?? "")) {
      const slabId = (vals[1] ?? "").trim();
      const invKey = "stonexa-module-slabInventory-v1";
      const invRows = readStoredRowsOrSeed(invKey, (moduleDemo.slabInventory?.rows ?? []).map(r => [...r]));
      const slab = invRows.find(row => row[0] === slabId);
      if (!slab) {
        setNotice(isHindi ? "QC में दिया गया Slab ID Inventory में नहीं मिला। रिकॉर्ड सेव नहीं हुआ।" : "The QC slab ID was not found in inventory. The inspection was not saved.");
        return;
      }
      if (slab[5] === "Dispatched") {
        setNotice(isHindi ? "Dispatched स्लैब का QC रिकॉर्ड यहाँ अपडेट नहीं हो सकता।" : "A dispatched slab cannot be updated through this QC screen.");
        return;
      }
      const nextInvRows = applyQcResult(invRows, slabId, vals[4] ?? "", vals[12] ?? "");
      const nextQualityRows = editIdx === null ? [...localRows, finalVals] : localRows.map((row, index) => index === editIdx ? finalVals : row);
      try {
        commitStorageTransaction(window.localStorage, {
          [storageKey]: JSON.stringify(nextQualityRows),
          [invKey]: JSON.stringify(nextInvRows),
        }, "quality.inspection-and-stock-status.save", vals[0]);
      } catch {
        setNotice(isHindi ? "QC रिकॉर्ड और Slab Inventory एक साथ सेव नहीं हुए। कोई बदलाव लागू नहीं हुआ।" : "The QC record and slab inventory status could not be saved together. No changes were applied.");
        return;
      }
      setLocalRows(nextQualityRows);
      logActivity(vals[0] || page, editIdx === null ? "QC inspection created" : "QC inspection updated");
      const approvalSaved = vals[4] === "Rejected" ? createApproval("QC rejection", slabId, vals[0] || "") : true;
      const thicknessWarning = qcThicknessIssue(vals, invRows) ? (isHindi ? " वास्तविक मोटाई सहनशीलता से बाहर है।" : " Actual thickness is outside tolerance.") : "";
      setFormOpen(false);
      setNotice((isHindi ? "QC रिकॉर्ड और Slab status सेव हो गया।" : "QC record and slab status saved.") + thicknessWarning + (!approvalSaved ? (isHindi ? " QC rejection approval सेव नहीं हुआ; Approvals जाँचें।" : " QC rejection approval could not be saved; review Approvals.") : ""));
      showToast(isHindi ? "QC रिकॉर्ड सेव हो गया।" : "QC record saved.");
      return;
    }
    if (page === "polishing" && /^(Completed|Passed)$/i.test(vals[5] ?? "")) {
      const previousPolishing = editIdx === null ? undefined : localRows[editIdx];
      if (/^(Completed|Passed)$/i.test(previousPolishing?.[5] ?? "")) {
        setNotice(isHindi ? "Completed polishing रिकॉर्ड लॉक है। बदलाव के लिए supervisor से संपर्क करें।" : "Completed polishing records are locked. Contact a supervisor for a controlled correction.");
        return;
      }
      const slabIds = [...new Set((vals[1] ?? "").match(/SLB-[A-Z0-9-]+/gi) ?? [])].map(id => id.toLocaleUpperCase());
      if (!slabIds.length) {
        setNotice(isHindi ? "Polishing completion के लिए एक या अधिक valid Slab ID जरूरी हैं।" : "Enter one or more valid slab IDs before completing polishing.");
        return;
      }
      const invKey = "stonexa-module-slabInventory-v1";
      const invRows = readStoredRowsOrSeed(invKey, (moduleDemo.slabInventory?.rows ?? []).map(r => [...r]));
      const targetRows = invRows.filter(row => slabIds.includes((row[0] ?? "").toLocaleUpperCase()));
      if (targetRows.length !== slabIds.length) {
        setNotice(isHindi ? "एक या अधिक Slab ID Inventory में नहीं मिले। Polishing record सेव नहीं हुआ।" : "One or more slab IDs were not found in inventory. The polishing record was not saved.");
        return;
      }
      if (targetRows.some(row => ["Dispatched", "Sold", "Rejected"].includes(row[5] ?? ""))) {
        setNotice(isHindi ? "Dispatched, Sold या Rejected स्लैब की polishing completion स्वीकार नहीं है।" : "Polishing completion is not allowed for Dispatched, Sold or Rejected slabs.");
        return;
      }
      const nextInvRows = applyPolishingDone(invRows, vals[1] ?? "");
      const nextPolishingRows = editIdx === null ? [...localRows, finalVals] : localRows.map((row, index) => index === editIdx ? finalVals : row);
      try {
        commitStorageTransaction(window.localStorage, {
          [storageKey]: JSON.stringify(nextPolishingRows),
          [invKey]: JSON.stringify(nextInvRows),
        }, "polishing.completion-and-qc-pending.save", vals[0]);
      } catch {
        setNotice(isHindi ? "Polishing रिकॉर्ड और Slab Inventory एक साथ सेव नहीं हुए। कोई बदलाव लागू नहीं हुआ।" : "The polishing record and slab inventory could not be saved together. No changes were applied.");
        return;
      }
      setLocalRows(nextPolishingRows);
      logActivity(vals[0] || page, editIdx === null ? "polishing completed" : "polishing completed and updated");
      setFormOpen(false);
      setNotice(isHindi ? "Polishing पूरी हुई। स्लैब QC Pending में भेजे गए।" : "Polishing completed. Slabs moved to QC Pending.");
      showToast(isHindi ? "Polishing पूरी हुई।" : "Polishing completed.");
      return;
    }
    setLocalRows(old => editIdx === null ? [...old, finalVals] : old.map((r,i) => i === editIdx ? finalVals : r));
    // Cross-module side effects are create-only; editing a record must not
    // create duplicate supplier bills, vouchers, quotations or dispatches.
    const extraNotice = "";
    if (editIdx === null) {
    // v0.5 cross-module flows (localStorage demo stores)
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
    } else if (page === "enquiries" && vals[4] === "Converted") { const quotRows = readStoredRowsOrSeed("stonexa-module-quotations-v1", (moduleDemo.quotations?.rows ?? []).map(r => [...r])); const validTill = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); const qr = quotationRowForEnquiry(quotRows, vals, validTill); if (qr) writeStoredRows("stonexa-module-quotations-v1", [...quotRows, qr]);
    } else if (page === "quotations" && vals[5] === "Accepted") {
      const salesRows = readStoredRowsOrSeed("stonexa-module-sales-v1", (moduleDemo.sales?.rows ?? []).map(r => [...r]));
      const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      const orow = orderRowForQuotation(salesRows, vals, today);
      if (orow) writeStoredRows("stonexa-module-sales-v1", [...salesRows, orow]);
    }
    }
    logActivity(vals[0] || page, editIdx === null ? "created" : "edited");
    setFormOpen(false); setNotice((isHindi ? "रिकॉर्ड सेव हो गया।" : "Record saved.") + extraNotice); showToast(isHindi ? "रिकॉर्ड सेव हो गया।" : "Record saved.");
  };
  const removeRow = (idx:number) => { if (storageWarning || storageConflict) { setNotice(isHindi ? "Storage recovery या दूसरे tab का conflict बाकी है। अभी record delete नहीं कर सकते।" : "Storage recovery or a change from another tab is pending. Records cannot be deleted yet."); setConfirmRow(null); return; } if (!canDo(role, page, "delete")) { setNotice(isHindi ? "इस रिकॉर्ड को हटाने की अनुमति नहीं है।" : "This record cannot be deleted with the current permissions."); setConfirmRow(null); return; } const target = localRows[idx] ?? []; if (isDownstreamLockedRecord(page, target)) { setNotice(isHindi ? "यह रिकॉर्ड Stock/Accounting पर असर डाल चुका है; इसे सीधे delete नहीं कर सकते। Reversal/return प्रक्रिया अपनाएँ।" : "This record already affects stock or accounting and cannot be deleted directly. Use a reversal/return process."); setConfirmRow(null); return; } logActivity(localRows[idx]?.[0] || page, "deleted"); setLocalRows(old => old.filter((_,i) => i !== idx)); setPageNum(current => Math.max(1, Math.min(current, Math.ceil(Math.max(0, indexed.length - 1) / pageSize) || 1))); setConfirmRow(null); setNotice(isHindi ? "रिकॉर्ड हटा दिया गया।" : "Record deleted."); showToast(isHindi ? "रिकॉर्ड हटा दिया गया।" : "Record deleted."); };
  
  if (page === "purchase") return <PurchaseWorkspace language={language} role={role} />;
  if (page === "ledger" || page === "supplierBills") return <CreditorLedger language={language} />;
  if (page === "auditLog") return <AuditTrail language={language} />;

  
  const statIcon = (label: string) => { const s = label.toLowerCase(); if (s.includes("pending")) return <Clock size={17}/>; if (/(paid|completed|received|approved)/.test(s)) return <CheckCircle2 size={17}/>; if (/(available|stock|blocks|slabs)/.test(s)) return <Boxes size={17}/>; if (/(orders|jobs|batches)/.test(s)) return <ClipboardList size={17}/>; return <Activity size={17}/>; };
  const YardMap = () => { const locIdx = columns.findIndex(c => /YARD/i.test(c)); if (locIdx < 0 || statusColIdx < 0) return null; const groups = new Map<string, string[][]>(); rows.forEach(r => { const k = String(r[locIdx] ?? "—"); groups.set(k, [...(groups.get(k) ?? []), r]); }); return <div className="yard-map">{[...groups.entries()].map(([loc, rs]) => <div key={loc} className="yard-bay"><b>{loc}</b><div className="yard-chips">{rs.map(r => <span key={String(r[0])} className={`yard-chip ${/available/i.test(String(r[statusColIdx] ?? "")) ? "is-available" : /reserved/i.test(String(r[statusColIdx] ?? "")) ? "is-reserved" : ""}`}>{String(r[0] ?? "")}</span>)}</div></div>)}</div>; };
  const reloadLatest = () => {
    try {
      const raw = localStorage.getItem(storageKey);
      let rows: string[][];
      if (raw === null) rows = (demo?.rows || []).map(row => [...row]);
      else {
        const parsed: unknown = JSON.parse(raw);
        if (!isStoredRowsPayload(parsed)) { setStorageWarning(true); return; }
        rows = parsed;
      }
      setLocalRows(rows);
      setStorageBaseline(raw);
      setStorageWarning(false);
      setStorageConflict(false);
      setNotice(isHindi ? "Latest data reload हुआ। इस tab के unsaved बदलाव हट गए।" : "Latest data reloaded. Unsaved changes in this tab were discarded.");
    } catch {
      setStorageWarning(true);
      setNotice(isHindi ? "Latest data पढ़ा नहीं जा सका। Backup सुरक्षित रखा गया है।" : "Latest data could not be read. The backup has been preserved.");
    }
  };
  return <div className="module-workspace" key={page}>
    <PageHeading icon={<Factory size={14}/>} eyebrow={isHindi ? "वर्कस्पेस" : "Workspace"} title={title} subtitle={isHindi ? desc[1] : desc[0]}><button type="button" className="primary-btn" onClick={openAdd} disabled={!canDo(role, page, "add")}>＋ {isHindi ? "नया जोड़ें" : (demo?.action || "Add new")}</button></PageHeading>
    <div className="module-stat-grid">{metrics.map((label, i) => <StatCard key={`${page}-${label}`} label={isHindi ? (metricHi[label] || label) : label} icon={statIcon(label)} tone={(["blue", "green", "amber"] as const)[i] ?? "blue"} value={demo ? metricValue(label) : "—"} />)}</div>
    {page === "settings" && <BackupPanel language={language} />}
    {storageWarning && <div className="module-notice" role="alert">{isHindi ? "Local storage में डेटा सुरक्षित रूप से पढ़ा/सेव नहीं हो पाया। Automatic overwrite रोका गया है। पहले .corrupt-backup डेटा recover करें या storage ठीक करके page reload करें।" : "Local data could not be read or saved safely. Automatic overwrite is paused. Recover the .corrupt-backup data or repair browser storage, then reload this page."}</div>}{storageConflict && <div className="module-notice" role="alert">{isHindi ? "दूसरे tab में यह data बदल गया है। अपने बदलाव सुरक्षित रखने के लिए पहले export करें; latest data लोड करने पर इस tab के unsaved बदलाव हटेंगे।" : "This module changed in another tab. Export any local work first; reloading the latest data will discard unsaved changes in this tab."} <button type="button" className="wf-mini" onClick={reloadLatest}>{isHindi ? "Latest data reload करें" : "Reload latest data"}</button></div>}
    {notice && <div className="module-notice" role="status">{notice}</div>}
    <section className="panel module-records"><div className="module-records-head"><div><h2>{isHindi?"रिकॉर्ड":"Records"}</h2><p>{isHindi?`${rows.length} रिकॉर्ड दिखाए जा रहे हैं`:`Showing ${rows.length} records`}</p></div><label className="module-search"><Search size={16}/><input value={query} aria-label={isHindi?"रिकॉर्ड खोजें":"Search records"} onChange={e=>{setQuery(e.target.value); setPageNum(1);}} placeholder={isHindi?"रिकॉर्ड खोजें...":"Search records..."}/></label>{statusColIdx >= 0 && statusOptions.length > 1 && <select className="filter-select" aria-label={isHindi?"स्थिति से छाँटें":"Filter by status"} value={statusFilter} onChange={e=>{setStatusFilter(e.target.value); setPageNum(1);}}><option value="">{isHindi?"सभी स्थितियाँ":"All statuses"}</option>{statusOptions.map(o=><option key={o} value={o}>{o}</option>)}</select>}{dateColIdx >= 0 && <><label className="filter-date"><span>{isHindi?"तारीख से":"From date"}</span><input type="date" aria-label={isHindi?"तारीख से":"From date"} value={dateFrom} onChange={e=>{setDateFrom(e.target.value);setPageNum(1);}}/></label><label className="filter-date"><span>{isHindi?"तारीख तक":"To date"}</span><input type="date" aria-label={isHindi?"तारीख तक":"To date"} value={dateTo} onChange={e=>{setDateTo(e.target.value);setPageNum(1);}}/></label>{dateOptions.length > 1 && <select className="filter-select" aria-label={isHindi?"महीने से छाँटें":"Filter by month"} value={dateFilter} onChange={e=>{setDateFilter(e.target.value);setPageNum(1);}}><option value="">{isHindi?"सभी महीने":"All months"}</option>{dateOptions.map(o=><option key={o} value={o}>{o}</option>)}</select>}</>}<button type="button" className="secondary-btn" onClick={()=>downloadCsv(`stonexa-${page}.csv`, columns, rows)} aria-label={isHindi?"फ़िल्टर किए गए रिकॉर्ड CSV में निर्यात करें":"Export filtered records to CSV"}>{isHindi?"CSV निर्यात":"Export CSV"}</button>{(query || statusFilter || dateFilter || dateFrom || dateTo) && <button type="button" className="text-link clear-filters-btn" onClick={()=>{setQuery("");setStatusFilter("");setDateFilter("");setDateFrom("");setDateTo("");setPageNum(1);}}>{isHindi?"फ़िल्टर साफ़ करें":"Clear filters"}</button>}{!dateRangeValid && <span className="master-form-error" role="alert">{isHindi?"From date, To date से पहले होनी चाहिए।":"From date must be on or before To date."}</span>}</div>
      {page === "productionBatches" && <KanbanBoard columns={[{id:"Pending",title:isHindi?"बाकी":"Pending"},{id:"Running",title:isHindi?"चल रहा":"Running"},{id:"QC",title:"QC"},{id:"Done",title:isHindi?"पूर्ण":"Done"}]} items={rows.map(r => ({ id: String(r[0] ?? ""), title: String(r[0] ?? ""), sub: `${r[2] ?? ""} · ${r[3] ?? ""}`, column: r[statusColIdx] === "Completed" ? "Done" : r[statusColIdx] === "Running" ? "Running" : "Pending" }))}/>}
      {page === "blockYard" && <YardMap/>}
      <DataTable columns={columns.map(c=>({key:c,label:isHindi ? (colHi[c] || c) : c,numeric:isNumericTableColumn(c)}))} rows={paged} footerCells={columns.some(isSummableTableColumn) ? columns.map((c,i)=>i===0 ? (isHindi ? "कुल" : "Total") : isSummableTableColumn(c) ? sumTableColumn(rows,i) : null) : undefined} rowKey={([,idx])=>`${page}-${idx}`} cell={([row],j)=>(/GRANITE/i.test(columns[j]) && row[j] && row[j] !== "—") ? <span className="granite-cell"><GraniteSwatch name={row[j]}/>{row[j]}</span> : (columns[j] === "STATUS" || columns[j] === "RESULT") && row[j] ? <StatusBadge value={row[j]}/> : row[j] ?? "—"} actions={([row,idx])=><div className="master-row-actions dt-row-actions">{confirmRow===idx ? <><span className="master-confirm-text">{isHindi?"हटाएं?":"Delete?"}</span><button type="button" onClick={()=>removeRow(idx)} aria-label={(isHindi?"हटाएं":"Delete")+": "+(row[0] ?? idx)}><Check size={15}/></button><button type="button" onClick={()=>setConfirmRow(null)} aria-label={isHindi?"रद्द करें":"Cancel"}><X size={15}/></button></> : <><button type="button" className="dt-primary-row-action" onClick={()=>setViewIdx(idx)} aria-label={(isHindi?"देखें":"View")+": "+(row[0] ?? idx)} title={isHindi?"विवरण देखें":"View details"}><Eye size={15}/></button>{(canDo(role, page, "edit") || canDo(role, page, "delete")) && <details className="dt-action-menu"><summary aria-label={isHindi?"अन्य कार्रवाइयाँ":"More row actions"} title={isHindi?"अन्य कार्रवाइयाँ":"More actions"}><MoreHorizontal size={16}/></summary><div className="dt-action-menu-popover">{canDo(role, page, "edit") && <button type="button" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");openEdit(idx);}}><Pencil size={14}/>{isHindi?"संपादित करें":"Edit"}</button>}{canDo(role, page, "delete") && <button type="button" className="is-danger" onClick={e=>{e.currentTarget.closest("details")?.removeAttribute("open");setConfirmRow(idx);}}><Trash2 size={14}/>{isHindi?"हटाएँ":"Delete"}</button>}</div></details>}</>}</div>} actionsLabel={isHindi?"एक्शन":"Actions"} empty={<EmptyState title={isHindi?"कोई रिकॉर्ड नहीं मिला।":"No records found."} actionLabel={isHindi?"पहला रिकॉर्ड जोड़ें":"Add first record"} onAction={canDo(role, page, "add") ? () => openAdd() : undefined}/> } sortColumn={sortCol} sortDirection={sortDir} onSort={toggleSort} sortTitle={isHindi?"सॉर्ट करें":"Sort"} moreLabel={isHindi?"सभी कॉलम":"Show all columns"} lessLabel={isHindi?"कम कॉलम":"Show fewer columns"}/>
      <div className="module-records-foot"><span>{isHindi?"रिकॉर्ड इस ब्राउज़र में सेव होते हैं; अभी सर्वर से सिंक नहीं होते।":"Records are stored in this browser only; they are not synced to a server yet."}</span><span className="page-controls"><label className="page-size-control">{isHindi?"प्रति पृष्ठ":"Rows per page"}<select aria-label={isHindi?"प्रति पृष्ठ रिकॉर्ड":"Rows per page"} value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPageNum(1);}}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label><button type="button" className="text-link" disabled={safePage <= 1} onClick={()=>setPageNum(safePage - 1)}>{isHindi?"पिछला":"Prev"}</button><span>{isHindi?`पृष्ठ ${safePage}/${totalPages}`:`Page ${safePage}/${totalPages}`}</span><button type="button" className="text-link" disabled={safePage >= totalPages} onClick={()=>setPageNum(safePage + 1)}>{isHindi?"अगला":"Next"}</button><span>{isHindi?`कुल मिलान: ${rows.length}`:`${rows.length} matching records`}</span></span></div>
    {formOpen && <Modal title={editIdx===null ? (isHindi?"नया रिकॉर्ड जोड़ें":"Add new record") : (isHindi?"रिकॉर्ड संपादित करें":"Edit record")} description={title} ariaLabel={isHindi?"रिकॉर्ड फॉर्म":"Record form"} closeLabel={isHindi?"बंद करें":"Close"} onClose={()=>setFormOpen(false)} onSubmit={saveForm} onKeyDown={trapTab} footer={<><button type="button" className="secondary-btn" onClick={()=>setFormOpen(false)}>{isHindi?"रद्द करें":"Cancel"}</button><button type="submit" className="primary-btn"><Check size={15}/>{isHindi?"सेव करें":"Save record"}</button></>} footerNote={isHindi?"डेमो डेटा इस ब्राउज़र में सेव होता है; अभी सर्वर से कनेक्ट नहीं है।":"Demo records are stored in this browser only; no server connection yet."}><div className="master-form-grid">{columns.map((col,j)=>{ const baseOpts = editIdx !== null || col === "STATUS" ? colOptions(j) : null;
const opts = baseOpts && page === "sales" && col === "STATUS" && !baseOpts.includes("Dispatched") ? [...baseOpts, "Dispatched"] : baseOpts; return <label key={col} htmlFor={`field-${page}-${j}`}>{isHindi ? (colHi[col] || col) : col}{opts ? <select id={`field-${page}-${j}`} value={formValues[j] ?? ""} onChange={e=>setFormValues(old=>old.map((v,k)=>k===j?e.target.value:v))} required={j===0 || !/NOTES|REMARK|CHECK-IN|GST RATE|GST AMOUNT/i.test(col)} aria-required={j===0 || !/NOTES|REMARK|CHECK-IN|GST RATE|GST AMOUNT/i.test(col)}>{[...new Set([formValues[j] ?? "", ...opts])].filter(Boolean).map(o=><option key={o} value={o}>{o}</option>)}</select> : <input inputMode={/WEIGHT|COST|AMOUNT|QTY|HOURS|RATE/.test(col) ? "decimal" : undefined} autoFocus={j===0} id={`field-${page}-${j}`} placeholder={/DATE/.test(col) ? "27 Dec 2026" : /AMOUNT|COST|RATE|PRICE/.test(col) ? "10000" : /QTY|WEIGHT/.test(col) ? "10" : `e.g. ${col}`} value={formValues[j] ?? ""} onChange={e=>setFormValues(old=>old.map((v,k)=>k===j?e.target.value:v))} required={j===0 || !/NOTES|REMARK|CHECK-IN|GST RATE|GST AMOUNT/i.test(col)} aria-required={j===0 || !/NOTES|REMARK|CHECK-IN|GST RATE|GST AMOUNT/i.test(col)}/>}</label>; })}</div></Modal>}
    {viewIdx !== null && localRows[viewIdx] && <Modal className="module-detail-drawer" title={localRows[viewIdx][0] ?? "—"} description={title} ariaLabel={isHindi?"रिकॉर्ड विवरण":"Record details"} closeLabel={isHindi?"बंद करें":"Close"} onClose={()=>setViewIdx(null)} footer={<button type="button" className="primary-btn" onClick={()=>setViewIdx(null)}>{isHindi?"ठीक है":"Got it"}</button>}><div className="detail-list">{columns.map((col,j)=><div key={col}><span>{isHindi ? (colHi[col] || col) : col}</span><b>{localRows[viewIdx][j] ?? "—"}</b></div>)}</div>{readActivity(localRows[viewIdx][0] ?? "").length > 0 && <div className="activity-box"><h3>{isHindi ? "गतिविधि" : "Activity"}</h3>{readActivity(localRows[viewIdx][0] ?? "").map((a,i)=><p key={i}>{a.action} · {new Date(a.at).toLocaleString()}</p>)}</div>}</Modal>}
    </section>
    {((page as string) === "purchase" || page === "blockYard") && <section className="module-workflow-guide" aria-label={isHindi ? "कार्य प्रक्रिया" : "Workflow guide"}><div className="module-workflow-guide-head"><div><span className="module-guide-kicker">{isHindi ? "कार्य प्रक्रिया" : "WORKFLOW GUIDE"}</span><h2>{(page as string) === "purchase" ? (isHindi ? "खरीद से ब्लॉक आवक तक" : "Purchase to block inward") : (isHindi ? "ब्लॉक यार्ड नियंत्रण" : "Block yard control")}</h2></div><span className="module-guide-note">{isHindi ? "UI मार्गदर्शन" : "UI guidance"}</span></div><ol>{((page as string) === "purchase" ? (isHindi ? ["PO नंबर और सप्लायर दर्ज करें","ग्रेनाइट प्रकार, मात्रा और लैंडेड लागत भरें","Received होने पर ब्लॉक यार्ड में आवक जाँचें"] : ["Enter PO number and supplier","Add granite type, quantity and landed cost","When marked Received, verify the inward block in Block Yard"]) : (isHindi ? ["हर ब्लॉक का अलग Block ID रखें","माप, वजन और Yard Location अपडेट करें","कटिंग के बाद बचा उपयोगी हिस्सा Remnant के रूप में ट्रैक करें"] : ["Keep a unique Block ID for every block","Maintain dimensions, weight and yard location","Track usable leftover pieces as remnants after cutting"])).map((step,i)=><li key={step}><span>{i+1}</span>{step}</li>)}</ol><p>{(page as string) === "purchase" ? (isHindi ? "केवल Received खरीद से ब्लॉक यार्ड रिकॉर्ड बनता है; In Transit और Pending रिकॉर्ड अभी आवक नहीं हैं।" : "Only purchases marked Received create a Block Yard record; In Transit and Pending are not inward stock.") : (isHindi ? "ब्लॉक की स्थिति बदलने से पहले उसका वर्तमान स्थान और उत्पादन आवंटन जाँचें।" : "Check the current location and production allocation before changing a block's status.")}</p></section>}
  </div>;
}
