import { Activity, Boxes, CalendarCheck, ChartNoAxesCombined, ClipboardCheck, ClipboardList, Factory, FileText, Gauge, KeyRound, Landmark, LayoutDashboard, LayoutGrid, MessageCircle, Package, Percent, Receipt, Scissors, ScrollText, Settings, ShieldCheck, ShoppingCart, Sparkles, Truck, Users, Wallet, Warehouse, Building2, Calculator, CalendarRange, Layers, PackageOpen, Scale, Recycle, SlidersHorizontal, ArrowLeftRight, TrendingUp } from "lucide-react";
import type { Page, Role } from "./types";
import type { T } from "./copy";
import { appendAuditEntry } from "./auditTrail";
import { commitStorageTransaction, type StockAdjustmentSnapshot, type StockTransferSnapshot } from "./erpTransactions";
import { hasCorruptFinanceStorage } from "./financeStorageIntegrity";
import { buildCsv } from "./csvExport";

export type NavItem = { id: Page; icon: typeof LayoutDashboard; label: keyof T; roles: Role[] };
export type NavGroup = { title: string; items: NavItem[] };
export const navGroups: NavGroup[] = [
  { title: "WORKSPACE", items: [
    { id: "dashboard", icon: LayoutDashboard, label: "dashboard", roles: ["owner", "supervisor"] },
    { id: "worker", icon: ClipboardList, label: "worker", roles: ["owner", "supervisor", "worker"] },
    { id: "production", icon: Factory, label: "production", roles: ["owner", "supervisor", "worker"] },
    { id: "productionDashboard", icon: Gauge, label: "productionDashboard", roles: ["owner", "supervisor"] }
  ]},
  { title: "FACTORY OPERATIONS", items: [
    { id: "masters", icon: Boxes, label: "masters", roles: ["owner"] },
    { id: "purchase", icon: ShoppingCart, label: "purchase", roles: ["owner", "supervisor"] },
    { id: "supplierBills", icon: Receipt, label: "supplierBills", roles: ["owner"] },
    { id: "blockYard", icon: Warehouse, label: "blockYard", roles: ["owner", "supervisor"] },
    { id: "polishing", icon: Sparkles, label: "polishing", roles: ["owner", "supervisor", "worker"] },
    { id: "edgeCutting", icon: Scissors, label: "edgeCutting", roles: ["owner", "supervisor", "worker"] },
    { id: "slabInventory", icon: Package, label: "slabInventory", roles: ["owner", "supervisor"] },
    { id: "stockMovements", icon: Boxes, label: "stockMovements", roles: ["owner", "supervisor"] },
    { id: "unpolishedStock", icon: PackageOpen, label: "unpolishedStock", roles: ["owner", "supervisor"] },
    { id: "finishedSlabs", icon: Package, label: "finishedSlabs", roles: ["owner", "supervisor"] },
    { id: "warehouses", icon: Warehouse, label: "warehouses", roles: ["owner", "supervisor"] },
    { id: "stockTransfer", icon: ArrowLeftRight, label: "stockTransfer", roles: ["owner", "supervisor"] },
    { id: "stockAdjustment", icon: SlidersHorizontal, label: "stockAdjustment", roles: ["owner", "supervisor"] },
    { id: "remnants", icon: Recycle, label: "remnants", roles: ["owner", "supervisor"] },
    { id: "tileInventory", icon: LayoutGrid, label: "tileInventory", roles: ["owner", "supervisor"] },
    { id: "cutToSize", icon: LayoutGrid, label: "cutToSize", roles: ["owner", "supervisor"] },
    { id: "rawMaterial", icon: Layers, label: "rawMaterial", roles: ["owner", "supervisor"] },
    { id: "planning", icon: CalendarRange, label: "planning", roles: ["owner", "supervisor"] },
    { id: "productionOrders", icon: ClipboardList, label: "productionOrders", roles: ["owner", "supervisor"] },
    { id: "cuttingPlan", icon: CalendarRange, label: "cuttingPlan", roles: ["owner", "supervisor"] },
    { id: "cuttingEntry", icon: ClipboardList, label: "cuttingEntry", roles: ["owner", "supervisor"] },
    { id: "productionBatches", icon: Layers, label: "productionBatches", roles: ["owner", "supervisor"] },
    { id: "quality", icon: ShieldCheck, label: "quality", roles: ["owner", "supervisor"] },
    { id: "maintenance", icon: Gauge, label: "maintenance", roles: ["owner", "supervisor"] }
  ]},
  { title: "BUSINESS", items: [
    { id: "sales", icon: ClipboardCheck, label: "sales", roles: ["owner"] },
    { id: "quotations", icon: FileText, label: "quotations", roles: ["owner"] },
    { id: "invoices", icon: Receipt, label: "invoices", roles: ["owner"] },
    { id: "dispatch", icon: Truck, label: "dispatch", roles: ["owner"] },
    { id: "enquiries", icon: MessageCircle, label: "enquiries", roles: ["owner", "supervisor"] },
    { id: "attendance", icon: CalendarCheck, label: "attendance", roles: ["owner", "supervisor"] },
    { id: "payroll", icon: Wallet, label: "payroll", roles: ["owner"] },
    { id: "workerPerformance", icon: TrendingUp, label: "workerPerformance", roles: ["owner", "supervisor"] },
    { id: "reports", icon: ChartNoAxesCombined, label: "reports", roles: ["owner", "supervisor"] },
    { id: "costing", icon: Calculator, label: "costing", roles: ["owner"] },
    { id: "blockCosting", icon: Receipt, label: "blockCosting", roles: ["owner"] },
    { id: "costReconciliation", icon: Scale, label: "costReconciliation", roles: ["owner"] }
  ]},
  { title: "ACCOUNTING", items: [
    { id: "accounting", icon: Activity, label: "accounting", roles: ["owner"] },
    { id: "chartOfAccounts", icon: Calculator, label: "chartOfAccounts", roles: ["owner"] },
    { id: "journal", icon: ScrollText, label: "journal", roles: ["owner"] },
    { id: "paymentVoucher", icon: Wallet, label: "paymentVoucher", roles: ["owner"] },
    { id: "approvals", icon: ShieldCheck, label: "approvals", roles: ["owner"] },
    { id: "receiptVoucher", icon: Receipt, label: "receiptVoucher", roles: ["owner"] },
    { id: "contraVoucher", icon: ArrowLeftRight, label: "contraVoucher", roles: ["owner"] },
    { id: "ledger", icon: Landmark, label: "ledger", roles: ["owner"] },
    { id: "financialStatements", icon: ChartNoAxesCombined, label: "financialStatements", roles: ["owner"] },
    { id: "bankReconciliation", icon: ArrowLeftRight, label: "bankReconciliation", roles: ["owner"] },
    { id: "productionCostReconciliation", icon: Scale, label: "productionCostReconciliation", roles: ["owner"] },
    { id: "inventoryLedger", icon: Boxes, label: "inventoryLedger", roles: ["owner"] },
    { id: "gst", icon: Percent, label: "gst", roles: ["owner"] }
  ]},
  { title: "ADMINISTRATION", items: [
    { id: "company", icon: Building2, label: "company", roles: ["owner"] },
    { id: "branches", icon: Building2, label: "branches", roles: ["owner"] },
    { id: "users", icon: Users, label: "users", roles: ["owner"] },
    { id: "roles", icon: KeyRound, label: "roles", roles: ["owner"] },
    { id: "auditLog", icon: ScrollText, label: "auditLog", roles: ["owner"] },
    { id: "settings", icon: Settings, label: "settingsPage", roles: ["owner"] }
  ]}
];

export type MasterKind = "granite" | "parties" | "machines" | "units" | "employees" | "products" | "processes" | "thicknesses" | "costHeads" | "rates";
export type MasterRecord = { id: number; [key: string]: string | number };
export const masterConfig: Record<MasterKind, { en: string; hi: string; fields: { key: string; en: string; hi: string; placeholder: string }[]; seed: MasterRecord[] }> = {
  granite: { en: "Granite Varieties", hi: "ग्रेनाइट वैरायटी", fields: [{key:"name",en:"Granite name",hi:"ग्रेनाइट का नाम",placeholder:"e.g. Black Galaxy"},{key:"color",en:"Base colour",hi:"मुख्य रंग",placeholder:"Black"},{key:"origin",en:"Origin / quarry",hi:"उत्पत्ति / खदान",placeholder:"Andhra Pradesh"},{key:"thickness",en:"Available thickness",hi:"उपलब्ध मोटाई",placeholder:"18, 20, 30 mm"}], seed:[{id:1,name:"Black Galaxy",color:"Black",origin:"Andhra Pradesh",thickness:"18, 20, 30 mm"},{id:2,name:"Absolute Black",color:"Black",origin:"Karnataka",thickness:"18, 20 mm"},{id:3,name:"Tan Brown",color:"Brown",origin:"Telangana",thickness:"20, 30 mm"}] },
  parties: { en: "Parties", hi: "पार्टी मास्टर", fields: [{key:"name",en:"Party / company name",hi:"पार्टी / कंपनी का नाम",placeholder:"Company name"},{key:"type",en:"Party type",hi:"पार्टी का प्रकार",placeholder:"Supplier / Customer / Both"},{key:"mobile",en:"Mobile number",hi:"मोबाइल नंबर",placeholder:"10 digit mobile"},{key:"gst",en:"GSTIN",hi:"जीएसटी नंबर",placeholder:"Optional GSTIN"},{key:"openingBalance",en:"Opening balance (₹)",hi:"प्रारंभिक शेष (₹)",placeholder:"Payable + / Advance -"}], seed:[{id:1,name:"Shree Stone Suppliers",type:"Supplier",mobile:"9876543210",gst:"08ABCDE1234F1Z5",openingBalance:"0"},{id:2,name:"Marble House",type:"Customer",mobile:"9876501234",gst:"08PQRSX1234A1Z2",openingBalance:"0"}] },
  machines: { en: "Machines", hi: "मशीन मास्टर", fields: [{key:"code",en:"Machine ID",hi:"मशीन आईडी",placeholder:"MACH-001"},{key:"name",en:"Machine name",hi:"मशीन का नाम",placeholder:"Multi Blade Cutter 01"},{key:"category",en:"Process stage",hi:"प्रोसेस चरण",placeholder:"Block Cutting / Polishing"},{key:"type",en:"Machine type",hi:"मशीन का प्रकार",placeholder:"Single Blade / Multi Blade / Automatic Polishing"},{key:"blades",en:"Blade count",hi:"ब्लेड की संख्या",placeholder:"e.g. 1 or 12"},{key:"spacing",en:"Blade spacing",hi:"ब्लेड अंतर",placeholder:"e.g. 5 cm (Multi Blade)"},{key:"maxBlock",en:"Max block (L × W × H)",hi:"अधिकतम ब्लॉक (L × W × H)",placeholder:"e.g. 12 × 6 × 6 ft"},{key:"thickness",en:"Supported thickness",hi:"समर्थित मोटाई",placeholder:"16, 18, 20, 30 mm"},{key:"powerUnitsPerHour",en:"Power consumption (units/hour)",hi:"बिजली खपत (यूनिट/घंटा)",placeholder:"e.g. 30"},{key:"electricityRatePerUnit",en:"Electricity tariff (₹/unit)",hi:"बिजली दर (₹/यूनिट)",placeholder:"e.g. 8"},{key:"depreciationPerHour",en:"Depreciation (₹/hour)",hi:"मूल्यह्रास (₹/घंटा)",placeholder:"e.g. 200"},{key:"maintenancePerHour",en:"Maintenance (₹/hour)",hi:"मेंटेनेंस (₹/घंटा)",placeholder:"e.g. 50"},{key:"consumablesPerHour",en:"Consumables (₹/hour)",hi:"कंज्यूमेबल (₹/घंटा)",placeholder:"e.g. 100"},{key:"costPerHour",en:"Legacy cost/hour (reference only)",hi:"पुरानी लागत/घंटा (केवल संदर्भ)",placeholder:"Not used in component costing"},{key:"status",en:"Status",hi:"स्थिति",placeholder:"Active / Maintenance"}], seed:[{id:1,code:"MACH-001",name:"Single Blade Cutter 01",category:"Block Cutting",type:"Single Blade",blades:"1",spacing:"—",maxBlock:"12 × 6 × 6 ft",thickness:"16, 18, 20, 30 mm",powerUnitsPerHour:"30",electricityRatePerUnit:"8",depreciationPerHour:"200",maintenancePerHour:"50",consumablesPerHour:"100",costPerHour:"₹850",status:"Active"},{id:2,code:"MACH-002",name:"Multi Blade Cutter 01",category:"Block Cutting",type:"Multi Blade",blades:"12",spacing:"5 cm",maxBlock:"12 × 6 × 6 ft",thickness:"18, 20, 30 mm",powerUnitsPerHour:"30",electricityRatePerUnit:"8",depreciationPerHour:"200",maintenancePerHour:"50",consumablesPerHour:"100",costPerHour:"₹1,450",status:"Active"},{id:3,code:"MACH-003",name:"Auto Polishing Line 01",category:"Polishing",type:"Automatic Polishing",blades:"—",spacing:"—",maxBlock:"—",thickness:"—",powerUnitsPerHour:"18",electricityRatePerUnit:"8",depreciationPerHour:"120",maintenancePerHour:"30",consumablesPerHour:"80",costPerHour:"₹1,200",status:"Active"}] },
  units: { en: "Units of Measurement", hi: "माप की इकाइयाँ", fields: [{key:"name",en:"Unit name",hi:"इकाई का नाम",placeholder:"Square feet"},{key:"symbol",en:"Symbol",hi:"चिह्न",placeholder:"sq.ft"},{key:"category",en:"Category",hi:"श्रेणी",placeholder:"Area / Length / Weight"}], seed:[{id:1,name:"Square Feet",symbol:"sq.ft",category:"Area"},{id:2,name:"Millimetre",symbol:"mm",category:"Thickness"},{id:3,name:"Foot",symbol:"ft",category:"Length"},{id:4,name:"Inch",symbol:"in",category:"Length"},{id:5,name:"Kilogram",symbol:"kg",category:"Weight"}] },
  employees: { en: "Employees", hi: "कर्मचारी मास्टर", fields: [{key:"name",en:"Employee name",hi:"कर्मचारी का नाम",placeholder:"Full name"},{key:"role",en:"Work role",hi:"कार्य भूमिका",placeholder:"Operator / Supervisor / QC"},{key:"mobile",en:"Mobile number",hi:"मोबाइल नंबर",placeholder:"10 digit mobile"},{key:"shift",en:"Shift",hi:"शिफ्ट",placeholder:"A / B / General"}], seed:[{id:1,name:"Ramesh Kumar",role:"Operator",mobile:"9876500001",shift:"A"},{id:2,name:"Mohan Lal",role:"Operator",mobile:"9876500002",shift:"A"},{id:3,name:"Suresh Sharma",role:"Supervisor",mobile:"9876500003",shift:"General"}] },
  products: { en: "Product Master", hi: "प्रोडक्ट मास्टर", fields: [{key:"name",en:"Product name",hi:"प्रोडक्ट का नाम",placeholder:"e.g. Granite Slab"},{key:"type",en:"Product type",hi:"प्रोडक्ट प्रकार",placeholder:"Block / Slab / Tile / Cut-to-Size"},{key:"unit",en:"Stock unit",hi:"स्टॉक इकाई",placeholder:"MT / sq.ft / Nos"},{key:"status",en:"Status",hi:"स्थिति",placeholder:"Active / Future"}], seed:[{id:1,name:"Granite Block",type:"Block",unit:"MT",status:"Active"},{id:2,name:"Granite Slab",type:"Slab",unit:"sq.ft",status:"Active"},{id:3,name:"Granite Tile",type:"Tile",unit:"sq.ft",status:"Future"},{id:4,name:"Cut-to-Size Product",type:"Cut-to-Size",unit:"sq.ft",status:"Future"}] },
  processes: { en: "Process Master", hi: "प्रोसेस मास्टर", fields: [{key:"name",en:"Process name",hi:"प्रोसेस का नाम",placeholder:"e.g. Block Cutting"},{key:"input",en:"Input",hi:"इनपुट",placeholder:"e.g. Granite Block"},{key:"output",en:"Output",hi:"आउटपुट",placeholder:"e.g. Raw Slabs"},{key:"status",en:"Status",hi:"स्थिति",placeholder:"Active / Future"}], seed:[{id:1,name:"Block Cutting",input:"Granite Block",output:"Raw Slabs",status:"Active"},{id:2,name:"Polishing",input:"Raw Slabs",output:"Finished Slabs",status:"Active"},{id:3,name:"Edge Cutting",input:"Finished Slabs",output:"Sized Slabs",status:"Active"}] },
  thicknesses: { en: "Thickness Master", hi: "मोटाई मास्टर", fields: [{key:"code",en:"Thickness ID",hi:"मोटाई आईडी",placeholder:"THK-18"},{key:"name",en:"Thickness name",hi:"मोटाई का नाम",placeholder:"18 mm Standard"},{key:"nominal",en:"Nominal thickness",hi:"निर्धारित मोटाई",placeholder:"18"},{key:"unit",en:"Unit",hi:"इकाई",placeholder:"mm"},{key:"tolerance",en:"Tolerance (±)",hi:"सहनशीलता (±)",placeholder:"0.5"},{key:"status",en:"Status",hi:"स्थिति",placeholder:"Active / Inactive"}], seed:[{id:1,code:"THK-16",name:"16 mm Standard",nominal:"16",unit:"mm",tolerance:"0.5",status:"Active"},{id:2,code:"THK-18",name:"18 mm Standard",nominal:"18",unit:"mm",tolerance:"0.5",status:"Active"},{id:3,code:"THK-20",name:"20 mm Standard",nominal:"20",unit:"mm",tolerance:"0.5",status:"Active"},{id:4,code:"THK-30",name:"30 mm Standard",nominal:"30",unit:"mm",tolerance:"1",status:"Active"},{id:5,code:"THK-12",name:"12 mm Economy",nominal:"12",unit:"mm",tolerance:"0.5",status:"Inactive"}] },
  costHeads: { en: "Cost Head Master", hi: "कॉस्ट हेड मास्टर", fields: [{key:"code",en:"Cost head ID",hi:"कॉस्ट हेड आईडी",placeholder:"CH-001"},{key:"name",en:"Cost head name",hi:"कॉस्ट हेड का नाम",placeholder:"e.g. Cutting Cost"},{key:"category",en:"Category",hi:"श्रेणी",placeholder:"Purchase / Production / Overhead"},{key:"status",en:"Status",hi:"स्थिति",placeholder:"Active / Inactive"}], seed:[{id:1,code:"CH-001",name:"Block Purchase",category:"Purchase",status:"Active"},{id:2,code:"CH-002",name:"Freight",category:"Purchase",status:"Active"},{id:3,code:"CH-003",name:"Loading / Unloading",category:"Purchase",status:"Active"},{id:4,code:"CH-004",name:"Cutting Labour",category:"Production",status:"Active"},{id:5,code:"CH-005",name:"Cutting Machine",category:"Production",status:"Active"},{id:6,code:"CH-006",name:"Blade / Consumables",category:"Production",status:"Active"},{id:7,code:"CH-007",name:"Electricity",category:"Production",status:"Active"},{id:8,code:"CH-008",name:"Water",category:"Production",status:"Active"},{id:9,code:"CH-009",name:"Polishing Labour",category:"Production",status:"Active"},{id:10,code:"CH-010",name:"Polishing Machine",category:"Production",status:"Active"},{id:11,code:"CH-011",name:"Chemical / Abrasives",category:"Production",status:"Active"},{id:12,code:"CH-012",name:"Rework",category:"Production",status:"Active"},{id:13,code:"CH-013",name:"Other Expenses",category:"Overhead",status:"Active"}] },
  rates: { en: "Rate Configuration", hi: "दर विन्यास", fields: [{key:"code",en:"Rate ID",hi:"दर आईडी",placeholder:"RATE-01"},{key:"name",en:"Rate name",hi:"दर का नाम",placeholder:"e.g. Multi Blade Cutting"},{key:"type",en:"Rate type",hi:"दर प्रकार",placeholder:"Machine / Labour / Electricity"},{key:"rate",en:"Rate (₹)",hi:"दर (₹)",placeholder:"e.g. ₹14"},{key:"unit",en:"Unit",hi:"इकाई",placeholder:"sq.ft / kWh / kg"},{key:"effective",en:"Effective from",hi:"से प्रभावी",placeholder:"01 Apr 2026"},{key:"status",en:"Status",hi:"स्थिति",placeholder:"Active / Inactive"}], seed:[{id:1,code:"RATE-01",name:"Single Blade Cutting",type:"Machine",rate:"₹10",unit:"sq.ft",effective:"01 Apr 2026",status:"Active"},{id:2,code:"RATE-02",name:"Multi Blade Cutting",type:"Machine",rate:"₹14",unit:"sq.ft",effective:"01 Apr 2026",status:"Active"},{id:3,code:"RATE-03",name:"Labour",type:"Labour",rate:"₹6",unit:"sq.ft",effective:"01 Apr 2026",status:"Active"},{id:4,code:"RATE-04",name:"Manual Polishing",type:"Labour",rate:"₹18",unit:"sq.ft",effective:"01 Apr 2026",status:"Active"},{id:5,code:"RATE-05",name:"Automatic Polishing",type:"Machine",rate:"₹12",unit:"sq.ft",effective:"01 Apr 2026",status:"Active"},{id:6,code:"RATE-06",name:"Electricity",type:"Electricity",rate:"₹8",unit:"kWh",effective:"01 Apr 2026",status:"Active"},{id:7,code:"RATE-07",name:"Consumable",type:"Machine",rate:"₹4",unit:"sq.ft",effective:"01 Apr 2026",status:"Active"},{id:8,code:"RATE-08",name:"Waste Disposal",type:"Labour",rate:"₹35",unit:"kg",effective:"01 Apr 2026",status:"Active"}] }
};

export type DemoModule = { metrics: [string,string,string]; columns: string[]; rows: string[][]; action: string };
export const moduleDemo: Partial<Record<Page,DemoModule>> = {
  purchase:{metrics:["Purchase orders","Blocks received","Pending inward"],columns:["PO NUMBER","SUPPLIER","MATERIAL","QUANTITY","STATUS","DATE","LANDED COST"],rows:[["PO-0261","Shree Granite Suppliers","Black Galaxy blocks","2 Blocks","Received","27 Dec 2026","₹ 4,80,000"],["PO-0262","Rajasthan Stone Co.","Tan Brown blocks","3 Blocks","In Transit","26 Dec 2026","₹ 3,60,000"],["PO-0263","Marble House","Steel & consumables","12 Items","Pending","26 Dec 2026","₹ 45,000"]],action:"New purchase order"},
  supplierBills:{metrics:["Bills this month","Pending bills","Paid bills"],columns:["BILL NO","SUPPLIER","PO NUMBER","BILL DATE","AMOUNT (₹)","GST (₹)","STATUS"],rows:[["BILL-301","Shree Granite Suppliers","PO-0261","27 Dec 2026","₹4,80,000","₹86,400","Paid"],["BILL-302","Rajasthan Stone Co.","PO-0262","26 Dec 2026","₹3,60,000","₹64,800","Pending"],["BILL-303","Mohan Minerals","PO-0260","25 Dec 2026","₹2,10,000","₹37,800","Paid"]],action:"New supplier bill"},
  blockYard:{metrics:["Available blocks","Reserved blocks","Usable remnants"],columns:["BLOCK ID","GRANITE","DIMENSIONS (FT)","WEIGHT","YARD LOCATION","STATUS","SUPPLIER","COST (₹)"],rows:[["BLK-0012","Black Galaxy","10 × 6 × 5","8.4 MT","Yard A · Bay 02","Available","Shree Granite Suppliers","₹4,80,000"],["BLK-0015","Absolute Black","9 × 5 × 4.5","6.1 MT","Yard A · Bay 04","Reserved","Rajasthan Stone Co.","₹4,20,000"],["BLK-0018","Tan Brown","8 × 5 × 4","5.2 MT","Yard B · Bay 01","Available","Rajasthan Stone Co.","₹3,60,000"]],action:"Add block"},
  polishing:{metrics:["Jobs in queue","Manual jobs","Automatic jobs"],columns:["JOB ID","SLAB / BATCH","POLISHING TYPE","MACHINE","ASSIGNED TO","STATUS","HOURS","RESULT","COST (₹)","FINISH","START TIME","END TIME","CONSUMABLES","LABOUR COST (₹)","MACHINE COST (₹)","REMARKS"],rows:[["POL-0108","BATCH-024 · 8 slabs","Automatic","Auto Polish 01","Ramesh","In Progress","6.5","—","₹3,900","Mirror Gloss","08:00 AM","—","Diamond pad set","₹900","₹3,000","—"],["POL-0109","SLB-0421","Manual","Manual Line 02","Mohan","Pending","","—","₹450","Mirror Gloss","—","—","Resin pad set","₹450","₹0","—"],["POL-0110","BATCH-025 · 6 slabs","Automatic","Auto Polish 02","Suresh","Passed","4.0","6 Pass","₹2,400","Honed","09:00 AM","01:00 PM","Abrasive belt","₹600","₹1,800","—"],["POL-0111","BATCH-026 · 20 slabs","Automatic","Auto Polish 01","Ramesh","Passed","7.5","18 Pass · 2 Rework","₹7,500","Mirror Gloss","07:30 AM","03:00 PM","Diamond pad set","₹1,500","₹6,000","2 slabs sent for rework"],["POL-0112","BATCH-026 · 2 slabs (SLB-0422)","Manual","Manual Line 02","Mohan","Rework Required","","—","₹450","Mirror Gloss","—","—","Resin pad set","₹450","₹0","Rework of POL-0111 — separate expense/history"]],action:"Create polishing job"},
  slabInventory:{metrics:["Available slabs","Reserved slabs","Total area (sq.ft)"],columns:["SLAB ID","GRANITE","FINISH / LOCATION","DIMENSIONS","THICKNESS","STATUS","SOURCE BLOCK","BATCH","POLISH","GRADE","LOCATION","COST (₹)","RATE (₹/SQ.FT)","VOLUME (CFT)","WEIGHT (KG)"],rows:[["SLB-0421","Black Galaxy","Polished · Rack A1","10.2 × 5.4 ft","18 mm","Available","BLK-0012","CUT-2026-0141","Manual","A","Row-A · Rack A1","₹6,120","₹111","3.25","249 kg"],["SLB-0422","Black Galaxy","Flamed · Rack A2","10.0 × 5.1 ft","20 mm","Reserved","BLK-0015","CUT-2026-0142","Manual","B","Row-A · Rack A2","₹6,120","₹120","3.35","256 kg"],["SLB-0423","Tan Brown","Polished · Rack B1","9.8 × 5.0 ft","18 mm","Available","BLK-0018","CUT-2026-0143","Automatic","A","Row-B · Rack B1","₹5,880","₹120","2.89","221 kg"]],action:"Add slab"},
  stockMovements:{metrics:["Total movements","Dispatch movements","Rejected movements"],columns:["TXN ID","DATE","ITEM","FROM","TO","QTY","REF"],rows:[["TXN-9001","27 Dec 2026","BLK-0012","Supplier","Block Yard","1 pc","PO-0277"],["TXN-9002","27 Dec 2026","BLK-0012","Block Yard","Cutting Machine","1 pc","PO-CUT-2026-0048"],["TXN-9003","27 Dec 2026","SLB-0421","Cutting Process","Unpolished Stock","1 pc","CUT-2026-0141"],["TXN-9004","27 Dec 2026","SLB-0421","Unpolished Stock","Polishing","1 pc","POL-0109"],["TXN-9005","27 Dec 2026","SLB-0421","Polishing","QC","1 pc","POL-0109"],["TXN-9006","27 Dec 2026","SLB-0421","QC","Finished Stock","1 pc","QC-2026-0092"],["TXN-9007","27 Dec 2026","SLB-0422","Finished Stock","Customer Order","1 pc","SO-5521"],["TXN-9008","26 Dec 2026","SLB-0398","Finished Stock","Customer","1 pc","LR-0110"]],action:"Record movement"},
  productionBatches:{metrics:["Total batches","Running batches","Completed batches"],columns:["BATCH ID","ORDER NO","BLOCK ID","MACHINE","PROCESS","START DATE","SLABS","STATUS"],rows:[["CUT-2026-0141","PO-CUT-2026-0048","BLK-0012","Multi Blade Cutter 01","Cutting","26 Dec 2026","20","Completed"],["CUT-2026-0142","PO-CUT-2026-0049","BLK-0015","Single Blade Cutter 01","Cutting","27 Dec 2026","4","Running"],["CUT-2026-0143","PO-CUT-2026-0051","BLK-0021","Multi Blade Cutter 01","Cutting","28 Dec 2026","0","Scheduled"]],action:"New production batch"},
  quality:{metrics:["Inspections today","Passed slabs","QC pending"],columns:["QC ID","SLAB ID","INSPECTION","INSPECTOR","RESULT","DATE","SURFACE QUALITY","CRACK","COLOUR VARIATION","PATCH","ACTUAL THICKNESS","DIMENSION","POLISH QUALITY","EDGE CONDITION"],rows:[["QC-0181","SLB-0421","Surface & dimensions","Amit","Passed","27 Dec 2026","Pass","No","A","No","18.2 mm","10.2 × 5.4 ft","A","Pass"],["QC-0182","SLB-0422","Surface finish","Vijay","Rework","27 Dec 2026","Defect","No","B","Yes","19.8 mm","10.0 × 5.1 ft","B","Defect"],["QC-0183","SLB-0423","Dimension check","Amit","Pending","27 Dec 2026","—","—","—","—","—","—","—","—"],["QC-0184","SLB-0422","Re-inspection after rework","Vijay","Passed","27 Dec 2026","Pass","No","A","No","20.1 mm","10.0 × 5.1 ft","A","Pass"]],action:"Start inspection"},
  sales:{metrics:["Open orders","Dispatched orders","Order value"],columns:["ORDER ID","CUSTOMER","ORDER DETAILS","ORDER QTY","STATUS","DATE"],rows:[["SO-0108","Shree Marbles","Black Galaxy · 18 mm polished","420 sq.ft","Confirmed","27 Dec 2026"],["SO-0109","Arihant Stones","Tan Brown · 20 mm flamed","260 sq.ft","Processing","26 Dec 2026"],["SO-0110","Royal Buildmart","Absolute Black slabs","180 sq.ft","Pending","26 Dec 2026"]],action:"New sales order"},
  accounting:{metrics:["Receipts this month","Payments this month","Pending reconciliation"],columns:["VOUCHER","PARTY / HEAD","TRANSACTION","AMOUNT","PAYMENT MODE","DATE","STATUS"],rows:[["RC-0081","Shree Marbles","Customer receipt","₹ 2,45,000","Bank transfer","27 Dec 2026","Posted"],["PY-0064","Shree Granite Suppliers","Block purchase payment","₹ 1,80,000","NEFT","26 Dec 2026","Posted"],["EX-0032","Electricity","Factory utility expense","₹ 32,500","UPI","26 Dec 2026","Posted"]],action:"New voucher"},
  workerPerformance:{metrics:["Total workers","Active workers","Shift A workers"],columns:["WORKER","ROLE","SHIFT","SLABS TODAY","TARGET","EFFICIENCY","STATUS"],rows:[["Ramesh Kumar","Operator","A","8","10","80%","Active"],["Mohan Lal","Operator","A","6","10","60%","Active"],["Amit Verma","QC Inspector","General","12","12","100%","Active"]],action:"Add worker record"},
  reports:{metrics:["Slabs produced","Stock valuation (₹)","Waste & rejection"],columns:["REPORT ID","REPORT NAME","PERIOD","KEY METRIC","GENERATED BY","DATE","STATUS"],rows:[["RPT-001","Production performance","Dec 2026","Slabs produced","Stonexa Admin","27 Dec 2026","Generated"],["RPT-002","Block & slab stock","As of today","Stock area","Stonexa Admin","27 Dec 2026","Generated"],["RPT-003","Production costing","Dec 2026","Cost per sq.ft","Stonexa Admin","26 Dec 2026","Generated"],["RPT-004","Sales performance","Dec 2026","Order value","Stonexa Admin","27 Dec 2026","Generated"]],action:"Generate report"},
  branches:{metrics:["Registered branches","Active branches","Pending setup"],columns:["BRANCH CODE","BRANCH NAME","COMPANY","CITY","TYPE","STATUS"],rows:[["HO-01","Head Office","Stonexa Granites Pvt. Ltd.","Jaipur","Factory","Active"],["BR-JOD","Jodhpur Branch","Stonexa Granites Pvt. Ltd.","Jodhpur","Wholesale","Active"],["BR-IND","Indore Branch","New Client Traders (Demo)","Indore","New","Pending"]],action:"Add branch"},
  users:{metrics:["Active users","Roles configured","Invitations pending"],columns:["USER ID","USER","EMAIL","ACCESS ROLE","STATUS","LAST ACTIVE"],rows:[["USR-001","Stonexa Admin","admin@stonexa.in","Owner","Active","Today, 10:20 AM"],["USR-002","Ramesh Kumar","ramesh@stonexa.in","Operator","Active","Today, 09:45 AM"],["USR-003","Mohan Singh","mohan@stonexa.in","Supervisor","Invitation pending","—"]],action:"Add user"},
  maintenance:{metrics:["Registered machines","Preventive due","Open breakdowns"],columns:["TICKET ID","MACHINE","MAINTENANCE TASK","PRIORITY","ASSIGNED TO","STATUS"],rows:[["MNT-0041","Multi Blade Cutter 01","Blade alignment check","Medium","Mahesh","Scheduled"],["MNT-0042","Auto Polish 01","Belt inspection","High","Raju","In Progress"],["MNT-0043","Single Blade Cutter 02","Hydraulic leak","Urgent","Service team","Open"]],action:"Create maintenance ticket"},
  settings:{metrics:["Factory preferences","Workflow rules","Pending configuration"],columns:["SETTING","PREFERENCE","CURRENT VALUE","SCOPE","STATUS","UPDATED"],rows:[["SET-001","Measurement units","Feet / Inches · mm","Factory-wide","Configured","27 Dec 2026"],["SET-002","Slab numbering","SLB-{YYYY}-{####}","Production","Configured","27 Dec 2026"],["SET-003","QC approval required","Enabled","Slab dispatch","Configured","26 Dec 2026"]],action:"Edit preferences"},
  edgeCutting:{metrics:["Jobs in queue","Manual jobs","Automatic jobs"],columns:["JOB ID","SLAB ID","REQUIRED SIZE","MACHINE","ASSIGNED TO","STATUS"],rows:[["EC-0201","SLB-0421","24 × 12 in","Edge Cutter 01","Ramesh","Running"],["EC-0202","SLB-0423","30 × 15 in","Edge Cutter 01","Mohan","Queued"],["EC-0203","SLB-0422","24 × 24 in","Edge Cutter 02","Suresh","Completed"]],action:"Create edge cutting job"},
  tileInventory:{metrics:["Available tiles","Reserved tiles","Total area (sq.ft)"],columns:["TILE ID","GRANITE","SIZE","THICKNESS","LOCATION","STATUS"],rows:[["TL-1001","Black Galaxy","24 × 24 in","18 mm","Tile Rack A · Bay 01","Available"],["TL-1002","Tan Brown","30 × 15 in","20 mm","Tile Rack B · Bay 02","Reserved"],["TL-1003","Absolute Black","24 × 12 in","18 mm","Tile Rack A · Bay 04","Available"]],action:"Add tiles"},
  quotations:{metrics:["Open quotations","Accepted quotations","Quotation value"],columns:["QUOTE ID","CUSTOMER","ITEM DETAILS","QTY","VALID TILL","STATUS"],rows:[["QT-0311","Shree Marbles","Black Galaxy polished slabs","420 sq.ft","10 Jan 2027","Open"],["QT-0312","Arihant Stones","Tan Brown flamed slabs","260 sq.ft","05 Jan 2027","Accepted"],["QT-0313","Royal Buildmart","Absolute Black slabs","180 sq.ft","02 Jan 2027","Sent"]],action:"New quotation"},
  invoices:{metrics:["Invoices issued","Receipts this month","Pending payments"],columns:["INVOICE ID","CUSTOMER","TAXABLE AMOUNT (₹)","STATUS","DATE","DUE DATE","GST RATE (%)","GST AMOUNT (₹)"],rows:[["INV-5011","Shree Marbles","₹ 5,04,000","Paid","27 Dec 2026","30 Dec 2026"],["INV-5012","Arihant Stones","₹ 3,12,000","Pending","27 Dec 2026","05 Jan 2027"],["INV-5013","Royal Buildmart","₹ 2,16,000","Issued","26 Dec 2026","08 Jan 2027"]],action:"New invoice"},
  dispatch:{metrics:["Vehicles in transit","Delivered today","Pending loading"],columns:["LR NUMBER","CUSTOMER","VEHICLE","DESTINATION","STATUS","DATE","SALES ORDER"],rows:[["LR-8111","Shree Marbles","RJ-08 TX 4412","Jaipur","In Transit","27 Dec 2026"],["LR-8112","Arihant Stones","RJ-14 UB 9021","Delhi","Delivered","27 Dec 2026"],["LR-8113","Royal Buildmart","RJ-08 PA 3350","Ahmedabad","Pending","27 Dec 2026"]],action:"New dispatch"},
  enquiries:{metrics:["Open enquiries","Enquiries today","Converted orders"],columns:["ENQUIRY ID","CUSTOMER","REQUIREMENT","QTY","STATUS","DATE"],rows:[["ENQ-201","Hotel Shree Palace","Black Galaxy counter slabs","300 sq.ft","Open","27 Dec 2026"],["ENQ-202","BuildCorp Ltd","Tan Brown tiles bulk","800 sq.ft","Follow-up","27 Dec 2026"],["ENQ-203","Metro Developers","Absolute Black slabs","150 sq.ft","Converted","26 Dec 2026"]],action:"New enquiry"},
  attendance:{metrics:["Present today","On leave today","Total employees"],columns:["EMPLOYEE","DEPARTMENT","SHIFT","STATUS","DATE","CHECK-IN"],rows:[["Ramesh Kumar","Production","A","Present","27 Dec 2026","08:02 AM"],["Mohan Lal","Production","A","Present","27 Dec 2026","08:15 AM"],["Suresh Sharma","Supervision","General","On Leave","27 Dec 2026","—"]],action:"Mark attendance"},
  payroll:{metrics:["Salary paid","Pending payroll","Total payroll (₹)"],columns:["EMPLOYEE","ROLE","EARNINGS","DEDUCTIONS","NET PAY","STATUS"],rows:[["Ramesh Kumar","Operator","₹ 18,000","₹ 1,800","₹ 16,200","Paid"],["Mohan Lal","Operator","₹ 17,000","₹ 1,700","₹ 15,300","Paid"],["Suresh Sharma","Supervisor","₹ 32,000","₹ 3,200","₹ 28,800","Pending"]],action:"Generate payroll"},
  ledger:{metrics:["Total entries","Pending reconciliation","Reconciled entries"],columns:["DATE","ACCOUNT HEAD","DEBIT (₹)","CREDIT (₹)","BALANCE (₹)","STATUS"],rows:[["27 Dec 2026","Shree Marbles (Debtor)","₹ 5,04,000","—","₹ 5,04,000","Pending","RC-SEED-0081","504000"],["27 Dec 2026","Shree Granite Suppliers (Creditor)","—","₹ 4,80,000","₹ 4,80,000","Reconciled","JV-SEED-0081","480000"],["26 Dec 2026","Electricity (Expense)","₹ 32,500","—","₹ 32,500","Reconciled","EX-SEED-0032","32500"]],action:"New entry"},
  gst:{metrics:["Pending returns","Returns filed","GST payable (₹)"],columns:["RETURN","PERIOD","TAXABLE VALUE","GST (₹)","STATUS","DUE DATE"],rows:[["GSTR-1","Nov 2026","₹ 18,40,000","₹ 2,20,800","Filed","11 Dec 2026"],["GSTR-3B","Nov 2026","₹ 18,40,000","₹ 2,20,800","Filed","20 Dec 2026"],["GSTR-1","Dec 2026","₹ 9,60,000","₹ 1,15,200","Pending","11 Jan 2027"]],action:"New GST return"},
  roles:{metrics:["Roles configured","Active users","Permissions pending"],columns:["ROLE","ACCESS LEVEL","MODULES","USERS","STATUS","UPDATED"],rows:[["Owner","Full access","All modules","1","Active","27 Dec 2026"],["Supervisor","Factory operations","Operations","3","Active","26 Dec 2026"],["Operator","Production tasks","Polishing, tasks","12","Active","26 Dec 2026"]],action:"New role"},
  auditLog:{metrics:["Activities today","Deleted records","Approved actions"],columns:["TIME","USER","ACTION","MODULE","STATUS","DATE"],rows:[["10:20 AM","Stonexa Admin","Approved PO-0288","Purchase","Approved","27 Dec 2026"],["11:05 AM","Stonexa Admin","Deleted slab SLB-0999","Slab Inventory","Deleted","27 Dec 2026"],["09:40 AM","Ramesh Kumar","Completed polishing job","Polishing","Recorded","26 Dec 2026"]],action:"New audit entry"},
  company:{metrics:["Registered companies","Active branches","Pending setup"],columns:["COMPANY","BRANCH","CITY","TYPE","STATUS","UPDATED"],rows:[["Stonexa Granites Pvt. Ltd.","Head Office","Jaipur","Factory","Active","27 Dec 2026"],["Stonexa Granites Pvt. Ltd.","Jodhpur Branch","Jodhpur","Wholesale","Active","26 Dec 2026"],["New Client Traders (Demo)","Branch 01","Indore","New","Pending","27 Dec 2026"]],action:"Add company"},
  cutToSize:{metrics:["Total products","Future products","Active-ready products"],columns:["PRODUCT","GRANITE","SIZE","THICKNESS","QTY","UNIT","STATUS"],rows:[["Cut-to-Size Slab","Black Galaxy","120 × 60 cm","20 mm","—","Pieces","Future"],["Kitchen Countertop","Absolute Black","240 × 65 cm","20 mm","—","Pieces","Future"],["Stair Tread","Tan Brown","100 × 30 cm","30 mm","—","Pieces","Future"]],action:"Plan cut-to-size product"},
  rawMaterial:{metrics:["Available items","Low stock items","Reserved items"],columns:["ITEM","CATEGORY","UNIT","STOCK","REORDER LEVEL","STATUS"],rows:[["Diamond blade 1200mm","Cutting consumable","Nos","14","20","Low Stock"],["Steel abrasive shot","Polishing","Kg","320","100","Available"],["Resin & wax set","Polishing","Set","6","10","Reserved"]],action:"Add material"},
  planning:{metrics:["Jobs in queue","Running jobs","Completed jobs"],columns:["JOB ID","BLOCK","PLANNED OUTPUT","MACHINE","SCHEDULED","OPERATIONS","STATUS"],rows:[["JOB-3301","BLK-0012","8-10 slabs","Multi Blade Cutter 01","27 Dec 2026","Cutting → Polishing","Running"],["JOB-3302","BLK-0015","6-8 slabs","Single Blade Cutter 01","28 Dec 2026","Cutting → Polishing","Queued"],["JOB-3303","BLK-0018","5-7 slabs","Single Blade Cutter 01","26 Dec 2026","Cutting only","Completed"]],action:"New production plan"},
  productionOrders:{metrics:["Total orders","Scheduled orders","Completed orders"],columns:["ORDER NO","DATE","BLOCK ID","GRANITE","MACHINE","OPERATOR","SUPERVISOR","PLAN","TARGET THICKNESS","PLANNED QTY","PRIORITY","REMARKS","STATUS"],rows:[["PO-CUT-2026-0048","27 Dec 2026","BLK-0012","Black Galaxy","Multi Blade Cutter 01","Ramesh Kumar","Suresh Sharma","Multiple","20 mm","8-10","Normal","Internal order","In Progress"],["PO-CUT-2026-0049","27 Dec 2026","BLK-0015","Black Galaxy","Single Blade Cutter 01","Mohan Lal","Suresh Sharma","Sequential","18 mm","6-8","Normal","—","Scheduled"],["PO-CUT-2026-0050","26 Dec 2026","BLK-0018","Tan Brown","Single Blade Cutter 01","Suresh Sharma","Stonexa Admin","Sequential","18 mm","5-7","Urgent","—","Completed"],["PO-CUT-2026-0051","28 Dec 2026","BLK-0021","Ruby Red","Multi Blade Cutter 01","Ramesh Kumar","Suresh Sharma","Multiple","30 mm","6","Normal","—","Draft"],["PO-CUT-2026-0052","25 Dec 2026","BLK-0019","Black Galaxy","Single Blade Cutter 01","Mohan Lal","Suresh Sharma","Sequential","20 mm","4","Urgent","—","On Hold"]],action:"Create production order"},
  costing:{metrics:["Jobs costed","Cost per sq.ft","Gross profit (₹)"],columns:["BLOCK","JOB ID","BLOCK COST (₹)","CUTTING (₹)","POLISHING (₹)","PRODUCTION COST (₹)","COST / SQ.FT","REVENUE (₹)","PROFIT (₹)","STATUS"],rows:[["BLK-0012","JOB-3301","₹ 4,80,000","₹ 18,400","₹ 14,000","₹ 5,12,400","₹ 998","₹ 6,40,000","₹ 1,27,600","Finalized"],["BLK-0015","JOB-3302","₹ 4,20,000","₹ 20,200","₹ 15,000","₹ 4,55,200","₹ 1,045","₹ 5,10,000","₹ 54,800","Finalized"],["BLK-0018","JOB-3303","₹ 3,36,000","₹ 15,900","₹ 11,000","₹ 3,62,900","₹ 976","₹ 4,20,000","₹ 57,100","Draft"]],action:"New cost estimate"},
  productionDashboard:{metrics:["Running jobs","Completed orders","Slabs produced today"],columns:["JOB ID","BLOCK","MACHINE","PLANNED OUTPUT","STATUS","DATE"],rows:[["JOB-3301","BLK-0012","Multi Blade Cutter 01","8-10 slabs","Running","27 Dec 2026"],["JOB-3302","BLK-0015","Single Blade Cutter 01","6-8 slabs","Queued","27 Dec 2026"],["JOB-3303","BLK-0018","Single Blade Cutter 01","5-7 slabs","Completed","26 Dec 2026"],["JOB-3304","BLK-0021","Multi Blade Cutter 01","6 slabs","Draft","28 Dec 2026"]],action:"New production job"},
  unpolishedStock:{metrics:["Unpolished slabs","Reserved slabs","Total area (sq.ft)"],columns:["SLAB ID","GRANITE","DIMENSIONS","THICKNESS","SOURCE BLOCK","BATCH","STATUS"],rows:[["SLB-0521","Black Galaxy","10.1 × 5.2 ft","18 mm","BLK-0012","CUT-2026-0151","Pending Polishing"],["SLB-0522","Black Galaxy","9.9 × 5.0 ft","18 mm","BLK-0012","CUT-2026-0151","Pending Polishing"],["SLB-0523","Tan Brown","9.5 × 4.8 ft","20 mm","BLK-0018","CUT-2026-0152","Reserved"]],action:"Add unpolished slab"},
  finishedSlabs:{metrics:["Available slabs","Reserved slabs","Total area (sq.ft)"],columns:["SLAB ID","GRANITE","FINISH","DIMENSIONS","THICKNESS","LOCATION","STATUS"],rows:[["SLB-0421","Black Galaxy","Polished","10.2 × 5.4 ft","18 mm","Row-A · Rack A1","Available for Sale"],["SLB-0424","Tan Brown","Polished","9.8 × 5.0 ft","18 mm","Row-B · Rack B1","Available for Sale"],["SLB-0422","Black Galaxy","Flamed","10.0 × 5.1 ft","20 mm","Row-A · Rack A2","Reserved"]],action:"Add finished slab"},
  warehouses:{metrics:["Total warehouses","Active warehouses","Total locations"],columns:["LOCATION ID","NAME","TYPE","PARENT","CAPACITY","STATUS"],rows:[["WH-01","Block Yard A","Yard","Stonexa Factory","40 blocks","Active"],["WH-02","Slab Warehouse · Row-A","Warehouse","Stonexa Factory","2,000 sq.ft","Active"],["WH-03","Tile Rack Area","Rack Zone","Stonexa Factory","500 sq.ft","Active"]],action:"Add warehouse location"},
  stockAdjustment:{metrics:["Adjustments today","Approved adjustments","Pending adjustments"],columns:["ADJ ID","DATE","ITEM","REASON","QTY CHANGE","STATUS"],rows:[["ADJ-001","27 Dec 2026","SLB-0455","Damage","-1 pc","Approved"],["ADJ-002","27 Dec 2026","BLK-0019","Stock count shortage","-1 pc","Pending"],["ADJ-003","27 Dec 2026","SLB-0460","Count correction","+2 pc","Approved"]],action:"New stock adjustment"},
  stockTransfer:{metrics:["Total transfers","Pending transfers","Approved transfers"],columns:["TRANSFER ID","SLAB / BLOCK","FROM LOCATION","TO LOCATION","DATE","USER","STATUS","APPROVAL"],rows:[["TRF-001","SLB-0421","Polishing Area","Finished Goods Warehouse","26 Dec 2026","Ramesh Kumar","Approved","Approved by Owner"],["TRF-002","BLK-0015","Yard","Cutting Area","27 Dec 2026","Suresh Sharma","Pending","—"],["TRF-003","SLB-0423","QC Area","Finished Goods Warehouse","27 Dec 2026","Amit Verma","Completed","Approved by Owner"]],action:"New stock transfer"},
  remnants:{metrics:["Remnant pieces","Scrap entries","Usable remnants"],columns:["ID","SOURCE BLOCK","TYPE","SIZE","WEIGHT","STATUS"],rows:[["REM-0012","BLK-0012","Remnant","4 × 2 ft","320 kg","Remnant"],["REM-0015","BLK-0015","Remnant","3 × 2 ft","210 kg","Remnant"],["SCR-0007","BLK-0018","Scrap","—","45 kg","Scrap"]],action:"Add remnant / scrap"},
  blockCosting:{metrics:["Total blocks","Total cost (₹)","Avg block cost/sq.ft"],columns:["BLOCK ID","PURCHASE (₹)","FREIGHT (₹)","LOADING (₹)","CUTTING (₹)","POLISHING (₹)","ELECTRICITY & CONSUMABLES (₹)","OTHER (₹)","TOTAL COST (₹)","AREA (SQ.FT)","COST / SQ.FT","STATUS"],rows:[["BLK-0012","₹1,00,000","₹10,000","₹3,000","₹12,000","₹8,000","₹5,000","₹2,000","₹1,40,000","412","₹340","Finalized"],["BLK-0015","₹95,000","₹9,500","₹2,800","₹11,200","₹7,400","₹4,600","₹1,800","₹1,32,300","380","₹348","Finalized"],["BLK-0018","₹88,000","₹8,800","₹2,600","₹10,400","₹6,900","₹4,200","₹1,600","₹1,22,500","350","₹350","Finalized"]],action:"New block costing"},
  costReconciliation:{metrics:["Reconciled jobs","Pending reconciliation","Variance (₹)"],columns:["JOB ID","BLOCK","ALLOCATED (₹)","ACTUAL (₹)","VARIANCE (₹)","STATUS"],rows:[["JOB-3301","BLK-0012","₹ 5,12,400","₹ 5,12,400","₹ 0","Reconciled"],["JOB-3303","BLK-0018","₹ 3,62,900","₹ 3,62,900","₹ 0","Reconciled"],["JOB-3302","BLK-0015","₹ 4,55,200","₹ 4,52,900","₹ 2,300","Pending"]],action:"Run reconciliation"},
  cuttingPlan:{metrics:["Total plans","Expected output (sq.ft)","Expected waste (kg)"],columns:["PLAN ID","ORDER NO","BLOCK DIMENSIONS","TARGET THICKNESS","KERF (MM)","DIRECTION","PLANNED CUTS","EXPECTED QTY","EXPECTED OUTPUT","EXPECTED WASTE","STATUS"],rows:[["PLAN-001","PO-CUT-2026-0048","10 × 6 × 5 ft","20 mm","4.5","Lengthwise","9","9","412 sq.ft","85 kg","Approved"],["PLAN-002","PO-CUT-2026-0049","9 × 5 × 4.5 ft","18 mm","4.5","Lengthwise","7","7","318 sq.ft","64 kg","Approved"],["PLAN-003","PO-CUT-2026-0051","—","30 mm","5","Crosswise","6","6","—","—","Draft"]],action:"New cutting plan"},
  cuttingEntry:{metrics:["Total entries","Completed entries","Pending entries"],columns:["ENTRY ID","ORDER NO","DATE","MACHINE","START TIME","END TIME","ACTUAL BLADES","SLABS MADE","DOWNTIME","POWER (UNITS)","REMARKS","STATUS"],rows:[["CUT-E01","PO-CUT-2026-0050","26 Dec 2026","Single Blade Cutter 01","09:05 AM","01:40 PM","1","6","25 min","18 units","—","Completed"],["CUT-E02","PO-CUT-2026-0048","27 Dec 2026","Multi Blade Cutter 01","10:15 AM","—","12","4","—","—","Blade change break","Pending"],["CUT-E03","PO-CUT-2026-0049","27 Dec 2026","Single Blade Cutter 01","08:00 AM","11:20 AM","1","5","10 min","12 units","—","Completed"]],action:"New cutting entry"}
};

export function metricValueFor(label:string, allRows:string[][]) {
  const countWhere = (re: RegExp) => allRows.filter(r => re.test(r.join(" "))).length;
  const l = label.toLowerCase();
  if (/approved/.test(l)) return String(countWhere(/approved/i));
  if (/passed/.test(l)) return String(countWhere(/passed/i));
  if (/future products/.test(l)) return String(countWhere(/future/i));
  if (/qc pending/.test(l)) return String(allRows.filter(r => /^(pending|rework)$/i.test(String(r[4] ?? "").trim())).length);
  if (/pending|queue|invitation|open/.test(l)) return String(countWhere(/pending|queued|in transit|rework|open|urgent|invitation/i));
  if (/received/.test(l)) return String(countWhere(/received/i));
  if (/dispatched/.test(l)) return String(countWhere(/dispatched/i));
  if (/automatic/.test(l)) return String(countWhere(/automatic/i));
  if (/manual/.test(l)) return String(countWhere(/manual/i));
  if (/available/.test(l)) return String(countWhere(/available/i));
  if (/reserved/.test(l)) return String(countWhere(/reserved/i));
  if (/active/.test(l)) return String(countWhere(/active/i));
  if (/accepted/.test(l)) return String(countWhere(/accepted|confirmed/i));
  if (/converted/.test(l)) return String(countWhere(/converted/i));
  if (/delivered/.test(l)) return String(countWhere(/delivered/i));
  if (/present today/.test(l)) return String(allRows.filter(r => { const d = r[4] ?? ""; return /present/i.test(r.join(" ")) && (!/\w{3} \d{4}/.test(d) || /27 dec|today/i.test(d)); }).length);
  if (/on leave today/.test(l)) return String(allRows.filter(r => { const d = r[4] ?? ""; return /leave/i.test(r.join(" ")) && (!/\w{3} \d{4}/.test(d) || /27 dec|today/i.test(d)); }).length);
  if (/present/.test(l)) return String(countWhere(/present/i));
  if (/leave/.test(l)) return String(countWhere(/leave/i));
  if (/transit/.test(l)) return String(countWhere(/transit/i));
  if (/paid/.test(l)) return String(countWhere(/paid/i));
  if (/filed/.test(l)) return String(countWhere(/filed/i));
  if (/reconciled/.test(l)) return String(countWhere(/reconciled/i));
  if (/delet/.test(l)) return String(countWhere(/delet/i));
  if (/avg block cost/.test(l)) { const lastRupee = (r: string[]) => { for (let i = r.length - 1; i >= 0; i--) { if (String(r[i] ?? "").includes("₹")) return r[i]; } return ""; }; const vals = allRows.map(r => parseFloat(String(lastRupee(r)).replace(/[^0-9.]/g, ""))).filter(v => Number.isFinite(v)); return vals.length ? "₹" + Math.round(vals.reduce((a, b) => a + b, 0) / vals.length).toLocaleString("en-IN") : "—"; }
  if (/total cost/.test(l)) return "₹" + allRows.reduce((s, r) => { let best = 0; for (const c of r) { const n = parseFloat((c || "").replace(/[^0-9.]/g, "")); if (/₹/.test(c) && Number.isFinite(n) && n > 1000) best = n; } return s + best; }, 0).toLocaleString("en-IN");
  if (/gst payable/.test(l)) { const sum = allRows.filter(r => /pending/i.test(r[4] ?? "")).reduce((s, r) => s + (parseFloat((r[3] ?? "").replace(/[^0-9.]/g, "")) || 0), 0); return sum > 0 ? "₹" + sum.toLocaleString("en-IN") : "—"; }
  if (/total payroll/.test(l)) { const sum = allRows.reduce((s, r) => s + (parseFloat((r[4] ?? "").replace(/[^0-9.]/g, "")) || 0), 0); return sum > 0 ? "₹" + sum.toLocaleString("en-IN") : "—"; }
  if (/pending reconciliation/.test(l)) return String(countWhere(/pending/i));
  if (/variance/.test(l)) { const sum = allRows.reduce((s, r) => s + (parseFloat((r[4] ?? "").replace(/[^0-9.-]/g, "")) || 0), 0); return sum !== 0 ? (sum < 0 ? "-₹" : "₹") + Math.abs(Math.round(sum)).toLocaleString("en-IN") : "—"; }
  if (/gross profit/.test(l)) { const sum = allRows.reduce((s, r) => s + (parseFloat((r[8] ?? "").replace(/[^0-9.-]/g, "")) || 0), 0); return sum !== 0 ? (sum < 0 ? "-₹" : "₹") + Math.abs(Math.round(sum)).toLocaleString("en-IN") : "—"; }
  if (/quotation value|total payroll|gst|cost per|gross profit|wastage cost|stock valuation|variance/.test(l)) return "—";
  if (/running/.test(l)) return String(countWhere(/running/i));
  if (/complet/.test(l)) return String(countWhere(/complet/i));
  if (/low/.test(l)) return String(countWhere(/low/i));
  if (/generated|today/.test(l)) return String(countWhere(/27 Dec|today/i));
  if (/expected output/.test(l)) return String(allRows.reduce((s,r)=>{const c=r.find(x=>/sq\.ft/.test(x)); const n=c?parseFloat(c):NaN; return s+(Number.isFinite(n)?n:0);},0));
  if (/expected waste/.test(l)) return String(allRows.reduce((s,r)=>{const c=r.find(x=>/kg/.test(x)); const n=c?parseFloat(c):NaN; return s+(Number.isFinite(n)?n:0);},0));
  if (/shift/.test(l)) return String(countWhere(/\bA\b|shift a/i));
  if (/total area/.test(l)) return allRows.reduce((s,r)=>{const c=r.find(x=>x.includes("×")); if(!c) return s; const nums=c.match(/\d+(?:\.\d+)?/g)?.map(Number)||[]; return s+(nums[0]&&nums[1]?nums[0]*nums[1]:0);},0).toFixed(2);
  if (/order value/.test(l)) return "—";
  if (/receipt/.test(l)) return String(countWhere(/receipt/i));
  if (/payment/.test(l)) return String(countWhere(/payment|expense/i));
  if (/scheduled/.test(l)) return String(countWhere(/scheduled/i));
  if (/scrap/.test(l)) return String(countWhere(/scrap/i));
  if (/remnant/.test(l)) return String(countWhere(/remnant/i));
  if (/preventive/.test(l)) return String(countWhere(/scheduled/i));
  return String(allRows.length);
}

export function compareCell(a: string, b: string): number {
  const clean = (s: string) => s.replace(/[^0-9.-]/g, "");
  const na = parseFloat(clean(a));
  const nb = parseFloat(clean(b));
  if (/^\d/.test(a.trim()) && !Number.isNaN(na) && !Number.isNaN(nb) && /^\d/.test(b.trim())) return na - nb;
  return a.localeCompare(b);
}

export function isStoredRowsPayload(value: unknown): value is string[][] {
  return Array.isArray(value) && value.every(row => Array.isArray(row) && row.every(cell => typeof cell === "string"));
}

export function hasStoredRowsConflict(currentRaw: string | null, baselineRaw: string | null, localRows: string[][]): boolean {
  return currentRaw !== JSON.stringify(localRows) && currentRaw !== baselineRaw;
}

export function readStoredRows(key: string): string[][] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (isStoredRowsPayload(parsed)) return parsed;
    // Preserve malformed data for manual recovery instead of silently overwriting it.
    try {
      const backupKey = `${key}.corrupt-backup`;
      if (!localStorage.getItem(backupKey)) localStorage.setItem(backupKey, raw);
    } catch { /* backup may fail when storage is full or unavailable */ }
    return [];
  } catch {
    try {
      const raw = localStorage.getItem(key);
      if (raw && !localStorage.getItem(`${key}.corrupt-backup`)) localStorage.setItem(`${key}.corrupt-backup`, raw);
    } catch { /* storage unavailable */ }
    return [];
  }
}

export function readStoredRowsStrict(key: string, seed: string[][], storage?: Storage): string[][] {
  let raw: string | null;
  try {
    const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
    if (!target) throw new Error("Browser storage is unavailable.");
    raw = target.getItem(key);
  } catch {
    throw new Error(`Browser storage is unavailable while reading ${key}.`);
  }
  if (raw === null) return seed.map(row => [...row]);
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error(`Stored data for ${key} is malformed JSON.`); }
  if (!Array.isArray(parsed) || !parsed.every(row => Array.isArray(row) && row.every(cell => typeof cell === "string"))) {
    throw new Error(`Stored data for ${key} has an invalid row structure.`);
  }
  return parsed as string[][];
}

export function readStoredRowsOrSeed(key: string, seed: string[][]): string[][] {
  try {
    // An intentionally empty array is a valid saved state; only a missing key
    // should fall back to demo rows after the user has deleted every record.
    if (localStorage.getItem(key) !== null) return readStoredRows(key);
  } catch { return seed.map(row => [...row]); }
  return seed.map(row => [...row]);
}

export function writeStoredRows(key: string, rows: string[][]): boolean {
  try {
    if (!Array.isArray(rows) || !rows.every(r => Array.isArray(r) && r.every(c => typeof c === "string"))) return false;
    localStorage.setItem(key, JSON.stringify(rows));
    return true;
  } catch { return false; }
}

export function upsertRowById(rows: string[][], row: string[]): string[][] {
  const i = rows.findIndex(r => r[0] === row[0]);
  return i < 0 ? [...rows, row] : rows.map((r, k) => k === i ? row : r);
}

// Re-saving a Received PO must not lose the block live yard status (e.g. Reserved) nor its supplier/cost cells.
export function yardRowPreservingStatus(yr: string[], existing: string[] | undefined): string[] {
  return existing && existing[5] && existing[5] !== "Available" ? [...yr.slice(0, 5), existing[5], yr[6] ?? "—", yr[7] ?? "—"] : yr;
}

// Purchase columns: PO NUMBER, SUPPLIER, MATERIAL, QUANTITY, STATUS, DATE, LANDED COST
export function yardRowFromPurchase(po: string[]): string[] | null {
  if (po[4] !== "Received") return null;
  const id = "BLK-" + po[0].replace(/^PO-/, "");
  const granite = po[2].replace(/\s*blocks?\s*$/i, "").trim() || po[2];
  return [id, granite, "—", "—", "Yard A · Bay 01", "Available", po[1] ?? "—", po[6] ?? "—"];
}

export function blockCostFromBlockPurchaseDrafts(drafts: unknown, blockCode: string): number {
  if (!Array.isArray(drafts) || !blockCode) return 0;
  for (const candidate of drafts) {
    if (!candidate || typeof candidate !== "object") continue;
    const draft = candidate as { status?: unknown; rate?: unknown; blocks?: unknown; supplierBill?: { freight?: unknown; royalty?: unknown; loadingExpense?: unknown; otherExpense?: unknown; taxableAmount?: unknown; discount?: unknown; ownTruckFreight?: unknown }; supplierBills?: unknown };
    if (draft.status !== "Inwarded" || !Array.isArray(draft.blocks)) continue;
    const blocks = draft.blocks as unknown[];
    const block = blocks.find(item => !!item && typeof item === "object" && ((item as { permanentBlockId?: unknown }).permanentBlockId === blockCode));
    if (!block) continue;
    const weight = Number((block as { weightTon?: unknown }).weightTon);
    const rate = Number(draft.rate);
    if (!Number.isFinite(weight) || weight <= 0 || !Number.isFinite(rate) || rate <= 0) return 0;
    const totalWeight = blocks.reduce((sum: number, item: unknown) => sum + (item && typeof item === "object" ? Math.max(0, Number((item as { weightTon?: unknown }).weightTon) || 0) : 0), 0);
    const bill = draft.supplierBill;
    const bills = (Array.isArray(draft.supplierBills) && draft.supplierBills.length ? draft.supplierBills : (bill ? [bill] : [])) as NonNullable<typeof bill>[];
    const baseNet = bills.reduce((sum: number, b) => sum + Math.max(0, (Number(b.taxableAmount) || 0) - Math.max(0, Number(b.discount) || 0)), 0);
    const shared = bills.reduce((sum: number, b) => sum + [b.freight, b.royalty, b.loadingExpense, b.otherExpense, b.ownTruckFreight].reduce((s2: number, value: unknown) => s2 + Math.max(0, Number(value) || 0), 0), 0);
    const baseTotal = baseNet > 0 ? baseNet : rate * totalWeight;
    const landed = bills.length && totalWeight > 0 ? (baseTotal + shared) * weight / totalWeight : weight * rate;
    return Math.round(landed * 100) / 100;
  }
  return 0;
}

export function blockCostFromPurchase(purchaseRows: string[][], blockCode: string): number {
  const row = purchaseRows.find(r => "BLK-" + r[0].replace(/^PO-/, "") === blockCode);
  if (!row) return 0;
  const n = parseFloat((row[6] ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isNaN(n) ? 0 : n;
}

// Keep derived slab cells consistent after manual edits: VOLUME/WEIGHT from dims+thickness, COST from area x rate.
export function normalizeSlabRow(row: string[]): string[] {
  const out = [...row];
  while (out.length < 15) out.push("—");
  const nums = (out[3] ?? "").match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const thick = parseFloat((out[4] ?? "").replace(/[^0-9.]/g, "")) || 0;
  if (nums.length >= 2) {
    const m = slabMeasurements(nums[0], nums[1], thick);
    out[13] = m.volumeCft.toFixed(2);
    out[14] = Math.round(m.weightKg) + " kg";
    const rate = parseFloat((out[12] ?? "").replace(/[^0-9.]/g, "")) || 120;
    out[11] = "₹" + slabCostInr(m.area, rate).toLocaleString("en-IN");
  }
  return out;
}
// Slab Inventory columns: SLAB ID, GRANITE, FINISH / LOCATION, DIMENSIONS, THICKNESS, STATUS, SOURCE BLOCK, BATCH
export function applyQcResult(rows: string[][], slabId: string, result: string, grade?: string): string[][] {
  // Pending = not yet inspected: inventory stock stays as it is. Dispatched slabs are never rewritten by a QC edit.
  const normalizedResult = result.trim().toLocaleLowerCase();
  if (!["approved", "passed", "pass", "rejected", "rework"].includes(normalizedResult)) return rows;
  const status = normalizedResult === "approved" || normalizedResult === "passed" || normalizedResult === "pass" ? "Available" : normalizedResult === "rejected" ? "Rejected" : "QC Hold";
  return rows.map(r => {
    if (r[0] !== slabId || r[5] === "Dispatched") return r;
    const base = [...r.slice(0, 5), status, ...r.slice(6)];
    if (grade && status === "Available" && base.length > 9) base[9] = grade;
    return base;
  });
}

export function applyPolishingDone(rows: string[][], slabRef: string): string[][] {
  const ids = new Set((slabRef.match(/SLB-[A-Z0-9-]+/gi) ?? []).map(id => id.toLocaleUpperCase()));
  if (!ids.size) return rows;
  return rows.map(row => {
    if (!ids.has((row[0] ?? "").toLocaleUpperCase())) return row;
    const currentStatus = row[5] ?? "";
    const status = ["Rejected", "Dispatched", "Sold"].includes(currentStatus) ? currentStatus : "QC Pending";
    return [row[0], row[1], "Polished · Rack A1", row[3] ?? "—", row[4] ?? "—", status, ...row.slice(6)];
  });
}

export type SlabDispatchCriteria = { granite: string; thicknessMm?: number; finish?: string };
export type SlabDispatchPlan = {
  valid: boolean;
  requestedArea: number;
  availableArea: number;
  dispatchedArea: number;
  remainingArea: number;
  dispatchedIds: string[];
  dispatchedItems: Array<{ slabId: string; areaSqFt: number }>;
  rows: string[][];
};

/** Derives product constraints from the sales order description using actual inventory master values. */
export function slabDispatchCriteriaForOrder(details: string, rows: string[][]): SlabDispatchCriteria | null {
  const normalized = details.trim().toLocaleLowerCase();
  if (!normalized) return null;
  const graniteNames = [...new Set(rows.map(row => (row[1] ?? "").trim()).filter(Boolean))]
    .filter(name => normalized.includes(name.toLocaleLowerCase()));
  if (graniteNames.length !== 1) return null;
  const thicknessMatch = normalized.match(/(\d+(?:\.\d+)?)\s*mm\b/i);
  const thicknessMm = thicknessMatch ? Number(thicknessMatch[1]) : undefined;
  const finishes = [...new Set(rows.map(row => (row[2] ?? "").split("·")[0].trim()).filter(Boolean))]
    .filter(finish => normalized.includes(finish.toLocaleLowerCase()));
  if (finishes.length > 1) return null;
  return { granite: graniteNames[0], ...(thicknessMm !== undefined ? { thicknessMm } : {}), ...(finishes[0] ? { finish: finishes[0] } : {}) };
}

/** Selects whole available slabs only when matching product stock covers the requested dispatch. */
export function planSlabDispatch(rows: string[][], qtySqFt: number, criteria?: SlabDispatchCriteria): SlabDispatchPlan {
  const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const areaOf = (row: string[]) => {
    const nums = (row[3] ?? "").match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    if (nums.length < 2 || !Number.isFinite(nums[0]) || !Number.isFinite(nums[1]) || nums[0] <= 0 || nums[1] <= 0) return 0;
    return round2(nums[0] * nums[1]);
  };
  const matchesCriteria = (row: string[]) => {
    if (!criteria) return true;
    if ((row[1] ?? "").trim().toLocaleLowerCase() !== criteria.granite.trim().toLocaleLowerCase()) return false;
    if (criteria.thicknessMm !== undefined) {
      const thickness = (row[4] ?? "").match(/(\d+(?:\.\d+)?)\s*mm\b/i);
      if (!thickness || Math.abs(Number(thickness[1]) - criteria.thicknessMm) > 0.001) return false;
    }
    if (criteria.finish && (row[2] ?? "").split("·")[0].trim().toLocaleLowerCase() !== criteria.finish.trim().toLocaleLowerCase()) return false;
    return true;
  };
  const requestedArea = Number.isFinite(qtySqFt) && qtySqFt > 0 ? round2(qtySqFt) : 0;
  const availableArea = round2(rows.reduce((sum, row) => sum + (row[5] === "Available" && matchesCriteria(row) ? areaOf(row) : 0), 0));
  if (requestedArea <= 0 || availableArea + 0.005 < requestedArea) {
    return { valid: false, requestedArea, availableArea, dispatchedArea: 0, remainingArea: round2(Math.max(0, requestedArea - availableArea)), dispatchedIds: [], dispatchedItems: [], rows };
  }
  let remaining = requestedArea;
  let dispatchedArea = 0;
  const dispatchedIds: string[] = [];
  const dispatchedItems: Array<{ slabId: string; areaSqFt: number }> = [];
  const nextRows = rows.map(row => {
    if (remaining <= 0.005 || row[5] !== "Available" || !matchesCriteria(row)) return row;
    const area = areaOf(row);
    if (area <= 0) return row;
    remaining = round2(remaining - area);
    dispatchedArea = round2(dispatchedArea + area);
    dispatchedIds.push(row[0] ?? "");
    dispatchedItems.push({ slabId: row[0] ?? "", areaSqFt: area });
    return [...row.slice(0, 5), "Dispatched", ...row.slice(6)];
  });
  if (remaining > 0.005) {
    return { valid: false, requestedArea, availableArea, dispatchedArea: 0, remainingArea: remaining, dispatchedIds: [], dispatchedItems: [], rows };
  }
  return { valid: true, requestedArea, availableArea, dispatchedArea, remainingArea: 0, dispatchedIds, dispatchedItems, rows: nextRows };
}

/** Compatibility helper: insufficient stock leaves every slab unchanged. */
export function dispatchSlabsForQty(rows: string[][], qtySqFt: number): string[][] {
  const plan = planSlabDispatch(rows, qtySqFt);
  return plan.valid ? plan.rows : rows;
}

export function nextDispatchLr(rows: string[][]): string {
  const max = rows.reduce((m, r) => { const n = parseInt(String(r[0] ?? "").replace(/^LR-/, ""), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 8110);
  return "LR-" + (max + 1);
}

export function dispatchRowForSale(rows: string[][], saleId: string, customer: string, date: string): string[] | null {
  if (!saleId.trim() || !customer.trim()) return null;
  const duplicateOrder = rows.some(row => (row[6] ?? "").trim() === saleId.trim());
  const ambiguousLegacyPending = rows.some(row => !(row[6] ?? "").trim() && row[1] === customer && row[4] === "Pending");
  if (duplicateOrder || ambiguousLegacyPending) return null;
  return [nextDispatchLr(rows), customer, "—", "—", "Pending", date || "—", saleId.trim()];
}

export function billRowForPurchase(rows: string[][], po: string[]): string[] | null {
  const poNo = po[0] ?? "";
  if (!poNo || rows.some(r => r[2] === poNo)) return null;
  const amount = parseFloat((po[6] ?? "").replace(/[^0-9.-]/g, "")) || 0;
  const max = rows.reduce((m, r) => { const n = parseInt(String(r[0] ?? "").replace(/^BILL-/, ""), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 300);
  return ["BILL-" + (max + 1), po[1] ?? "", poNo, po[5] ?? "—", "₹" + Math.round(amount).toLocaleString("en-IN"), "₹" + Math.round(amount * 0.18).toLocaleString("en-IN"), "Pending"];
}

export type InvoiceTaxAmounts = { taxable: number; gstRate: number; gst: number; invoiceTotal: number };

/** Invoice AMOUNT is taxable value; GST rate is entered per invoice and GST amount may be overridden manually. */
export function invoiceTaxAmounts(inv: string[]): InvoiceTaxAmounts | null {
  const taxable = parseFloat((inv[2] ?? "").replace(/[^0-9.-]/g, "")) || 0;
  if (!Number.isFinite(taxable) || taxable <= 0) return null;
  const hasRateField = inv.length > 6;
  const rateText = (inv[6] ?? "").replace(/%/g, "").trim();
  const gstRate = hasRateField ? Number(rateText) : 12; // legacy six-column invoices retain their historic demo rate.
  if ((hasRateField && !rateText) || !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) return null;
  const manualText = (inv[7] ?? "").trim();
  const manualGst = manualText ? Number(manualText.replace(/[^0-9.-]/g, "")) : null;
  const gst = manualGst === null ? Math.round((taxable * gstRate / 100 + Number.EPSILON) * 100) / 100 : manualGst;
  if (!Number.isFinite(gst) || gst < 0) return null;
  const invoiceTotal = Math.round((taxable + gst + Number.EPSILON) * 100) / 100;
  return { taxable, gstRate, gst, invoiceTotal };
}

export function voucherRowForInvoice(rows: string[][], inv: string[]): string[] | null {
  const invoiceId = (inv[0] ?? "").trim();
  const party = (inv[1] ?? "").trim();
  const tax = invoiceTaxAmounts(inv);
  if (!invoiceId || !party || !tax) return null;
  if (rows.some(row => row[7] === invoiceId)) return null;
  const max = rows.reduce((m, r) => { const n = parseInt(String(r[0] ?? "").replace(/^RC-/, ""), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 80);
  return ["RC-" + String(max + 1).padStart(4, "0"), party, "Customer receipt", "₹" + tax.invoiceTotal.toLocaleString("en-IN", { maximumFractionDigits: 2 }), "Bank transfer", inv[4] ?? "—", "Posted", invoiceId];
}

export function orderRowForQuotation(rows: string[][], quote: string[], date: string): string[] | null {
  const customer = quote[1] ?? "";
  const details = quote[2] ?? "";
  const qty = quote[3] ?? "";
  if (!customer) return null;
  if (rows.some(r => r[1] === customer && r[2] === details && r[3] === qty)) return null;
  const max = rows.reduce((m, r) => { const n = parseInt(String(r[0] ?? "").replace(/^SO-/, ""), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 110);
  return ["SO-" + String(max + 1).padStart(4, "0"), customer, details, qty, "Confirmed", date || "—"];
}

export function applyInvoiceToGst(rows: string[][], inv: string[]): string[][] {
  const tax = invoiceTaxAmounts(inv);
  if (!tax) return rows;
  const m = (inv[4] ?? "").match(/([A-Za-z]{3}) (\d{4})/);
  if (!m) return rows;
  const period = m[1] + " " + m[2];
  const fmt = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const periodRows = rows.map((row, index) => ({ row, index })).filter(item => item.row[0] === "GSTR-1" && item.row[1] === period);
  if (periodRows.length > 1 || (periodRows.length === 1 && periodRows[0].row[4] !== "Pending")) return rows;
  if (periodRows.length === 1) {
    const idx = periodRows[0].index;
    const taxable = (parseFloat((rows[idx][2] ?? "").replace(/[^0-9.-]/g, "")) || 0) + tax.taxable;
    const gst = (parseFloat((rows[idx][3] ?? "").replace(/[^0-9.-]/g, "")) || 0) + tax.gst;
    return rows.map((r, i) => i === idx ? [r[0] ?? "", r[1] ?? "", fmt(taxable), fmt(gst), r[4] ?? "Pending", r[5] ?? "—"] : r);
  }
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mi = months.indexOf(m[1]);
  if (mi < 0) return rows;
  const dueMon = mi === 11 ? "Jan" : months[mi + 1];
  const dueYear = mi === 11 ? Number(m[2]) + 1 : Number(m[2]);
  return [...rows, ["GSTR-1", period, fmt(tax.taxable), fmt(tax.gst), "Pending", "11 " + dueMon + " " + dueYear]];
}

export function quotationRowForEnquiry(rows: string[][], enq: string[], validTill: string): string[] | null {
  const customer = enq[1] ?? "";
  const details = enq[2] ?? "";
  const qty = enq[3] ?? "";
  if (!customer) return null;
  if (rows.some(r => r[1] === customer && r[2] === details && r[3] === qty)) return null;
  const max = rows.reduce((m, r) => { const n = parseInt(String(r[0] ?? "").replace(/^QT-/, ""), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 313);
  return ["QT-" + String(max + 1).padStart(4, "0"), customer, details, qty, validTill || "—", "Open"];
}

export function payrollVoucherRowForPayroll(rows: string[][], pay: string[], date: string): string[] | null {
  const party = pay[0] ?? "";
  const amount = parseFloat((pay[4] ?? "").replace(/[^0-9.-]/g, "")) || 0;
  if (!party || amount <= 0 || !date) return null;
  const periodKey = (value: string) => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value.trim().toLocaleLowerCase() : `${parsed.getFullYear()}-${parsed.getMonth() + 1}`;
  };
  if (rows.some(r => r[1] === party && r[2] === "Salary payment" && (parseFloat((r[3] ?? "").replace(/[^0-9.-]/g, "")) || 0) === amount && periodKey(r[5] ?? "") === periodKey(date))) return null;
  const max = rows.reduce((m, r) => { const n = parseInt(String(r[0] ?? "").replace(/^PY-/, ""), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 64);
  return ["PY-" + String(max + 1).padStart(4, "0"), party, "Salary payment", "₹" + Math.round(amount).toLocaleString("en-IN"), "Bank transfer", date, "Posted"];
}

export function blockCostingComputed(row: string[]): { total: string; perSqFt: string } {
  const parse = (v: string | undefined) => parseFloat((v ?? "").replace(/[^0-9.-]/g, "")) || 0;
  const total = [1, 2, 3, 4, 5, 6, 7].reduce((s, i) => s + parse(row[i]), 0);
  const area = parse(row[9]);
  return { total: "₹" + Math.round(total).toLocaleString("en-IN"), perSqFt: area > 0 ? "₹" + Math.round(total / area).toLocaleString("en-IN") : "—" };
}

export function costReconciliationVariance(row: string[]): string {
  const parse = (v: string | undefined) => parseFloat((v ?? "").replace(/[^0-9.-]/g, "")) || 0;
  const variance = Math.round(parse(row[2]) - parse(row[3]));
  return (variance < 0 ? "-₹" : "₹") + Math.abs(variance).toLocaleString("en-IN");
}

export function costingComputed(row: string[]): { production: string; profit: string } {
  const parse = (v: string | undefined) => parseFloat((v ?? "").replace(/[^0-9.-]/g, "")) || 0;
  const production = parse(row[2]) + parse(row[3]) + parse(row[4]);
  const profit = parse(row[7]) - production;
  const fmt = (v: number) => (v < 0 ? "-₹" : "₹") + Math.abs(Math.round(v)).toLocaleString("en-IN");
  return { production: fmt(production), profit: fmt(profit) };
}

export function workerEfficiency(row: string[]): string {
  const parse = (v: string | undefined) => parseFloat((v ?? "").replace(/[^0-9.]/g, "")) || 0;
  const target = parse(row[4]);
  return target > 0 ? String(Math.round((parse(row[3]) / target) * 100)) + "%" : "—";
}

export type ActivityEntry = { entity: string; action: string; at: string; prevHash?: string; hash?: string };

export function logActivity(entity: string, action: string): void {
  try {
    const raw = JSON.parse(localStorage.getItem("stonexa-activity-v1") ?? "[]") as unknown;
    const list: ActivityEntry[] = Array.isArray(raw) ? raw.filter((r): r is ActivityEntry => typeof r === "object" && r !== null && "entity" in r && "action" in r && "at" in r) : [];
    // Audit-grade retention: append-only, never truncated here; each entry chains onto the previous hash (see auditTrail.ts).
    list.push(appendAuditEntry(list, entity, action, new Date().toISOString()));
    localStorage.setItem("stonexa-activity-v1", JSON.stringify(list));
  } catch { /* storage unavailable */ }
}

export function readActivity(entity: string): ActivityEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem("stonexa-activity-v1") ?? "[]") as unknown;
    return Array.isArray(raw) ? (raw.filter((r): r is ActivityEntry => typeof r === "object" && r !== null && "entity" in r && "action" in r && "at" in r) as ActivityEntry[]).filter(e => e.entity === entity).slice(-8).reverse() : [];
  } catch { return []; }
}

export function readAllActivity(): ActivityEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem("stonexa-activity-v1") ?? "[]") as unknown;
    return Array.isArray(raw) ? (raw.filter((r): r is ActivityEntry => typeof r === "object" && r !== null && "entity" in r && "action" in r && "at" in r) as ActivityEntry[]) : [];
  } catch { return []; }
}

// ---- v0.6 advanced costing (Area allocation driver; other drivers are v1.0) ----
export type MachineProfile = { code: string; name: string; type: string; blades: number; spacing: string; maxBlock: string; thicknesses: string; costPerHour: string; method: "sequential" | "multiple" };
// Feet + inches entry converted to decimal feet: Length_ft = Feet + Inches/12 (inches >= 12 carry over).
export function ftInToFt(feet: number, inches: number): number {
  const f = Number.isFinite(feet) ? feet : 0;
  const i = Number.isFinite(inches) ? inches : 0;
  return Math.round((f + i / 12) * 100) / 100;
}
// Machine type and slab output method stay separate: a Single Blade machine also makes many slabs, just sequentially.
// Out-of-tolerance actual thickness raises a QC warning; nominal and actual stay separate records.
export function thicknessWarning(nominal: number, actual: number, tolerance: number): boolean {
  return Number.isFinite(nominal) && Number.isFinite(actual) && Number.isFinite(tolerance) && Math.abs(actual - nominal) > tolerance;
}
export function thicknessTolerance(nominal: string): number {
  const t = masterConfig.thicknesses.seed.find(r => r.status === "Active" && String(r.nominal) === nominal);
  const v = parseFloat(String(t?.tolerance ?? "0.5"));
  return Number.isFinite(v) ? v : 0.5;
}
// Quality: actual thickness (QC idx10) vs the slab nominal thickness (inventory idx4) outside master tolerance.
export function qcThicknessIssue(qcRow: string[], slabRows: string[][]): boolean {
  const slab = slabRows.find(r => r[0] === qcRow[1]);
  if (!slab) return false;
  const nominal = parseFloat((slab[4] ?? "").replace(/[^0-9.]/g, ""));
  const actual = parseFloat((qcRow[10] ?? "").replace(/[^0-9.]/g, ""));
  return thicknessWarning(nominal, actual, thicknessTolerance(String(Math.round(nominal))));
}
export function nextSlabCodeFrom(codes: string[]): string {
  const max = codes.reduce((m, c) => { const n = parseInt(c.slice(-3), 10); return Number.isNaN(n) ? m : Math.max(m, n); }, 0);
  return `SLB-2026-${String(max + 1).padStart(3, "0")}`;
}

// Split a decimal-feet value back into feet + inches (edit form).
export function splitFtIn(decimalFt:number): [number, number] {
  const v = Number.isFinite(decimalFt) && decimalFt > 0 ? decimalFt : 0;
  const ft = Math.floor(v);
  return [ft, Math.round((v - ft) * 120) / 10];
}
// Per-slab measurement record: area = L x W; volume from thickness (mm -> ft = /304.8); weight at granite density 76.46 kg/cft (demo constant).
export function slabMeasurements(lengthFt:number, widthFt:number, thicknessMm:number) {
  const area = lengthFt * widthFt;
  const volumeCft = area * (thicknessMm / 304.8);
  const weightKg = volumeCft * 76.46;
  return { area: Math.round(area * 100) / 100, volumeCft: Math.round(volumeCft * 100) / 100, weightKg: Math.round(weightKg * 10) / 10 };
}
// Per-slab cost: area x rate (demo rate 120/sq.ft unless the slab carries its own rate); shown on the Production Task slab row and stored in Slab Inventory.
export function slabCostInr(areaSqFt:number, ratePerSqFt = 120): number {
  return Math.round((Number.isFinite(areaSqFt) ? areaSqFt : 0) * ratePerSqFt);
}
// Thickness is recorded in mm (real value, not limited to 2/3 cm); screen display can switch mm/cm.
export function formatThickness(mm:number, unit:"mm"|"cm"): string {
  return unit === "cm" ? (parseFloat((mm / 10).toFixed(2)) + " cm") : (mm + " mm");
}

export function machineProfile(machine: string): MachineProfile {
  const seed = masterConfig.machines.seed.find(r => String(r.type ?? "").startsWith(machine === "single" ? "Single" : "Multi")) ?? masterConfig.machines.seed[0];
  const blades = parseInt(String(seed.blades ?? "1"), 10);
  return { code: String(seed.code ?? "MACH-001"), name: String(seed.name ?? ""), type: String(seed.type ?? ""), blades: Number.isFinite(blades) ? blades : 1, spacing: String(seed.spacing ?? "—"), maxBlock: String(seed.maxBlock ?? "—"), thicknesses: String(seed.thickness ?? "—"), costPerHour: String(seed.costPerHour ?? "—"), method: machine === "single" ? "sequential" : "multiple" };
}
export const COST_RATES = { cuttingSingle: 10, cuttingMulti: 14, labour: 6, polishingManual: 18, polishingAuto: 12, consumable: 4, wastePerKg: 35 };
export const FALLBACK_BLOCK_COSTS: Record<string, number> = { "BLK-2026-0012": 480000, "BLK-2026-0015": 420000, "BLK-2026-0018": 360000 };

export function computeJobCost(o: { blockCost: number; machine: string; totalArea: number; polishedArea: number; polishingAuto: boolean; wasteKg: number }) {
  const cutting = o.totalArea * (o.machine === "single" ? COST_RATES.cuttingSingle : COST_RATES.cuttingMulti);
  const labour = o.totalArea * COST_RATES.labour;
  const polishing = o.polishedArea * (o.polishingAuto ? COST_RATES.polishingAuto : COST_RATES.polishingManual);
  const consumable = o.totalArea * COST_RATES.consumable;
  const wastage = o.wasteKg * COST_RATES.wastePerKg;
  const total = o.blockCost + cutting + labour + polishing + consumable + wastage;
  return { cutting, labour, polishing, consumable, wastage, total, perSqFt: o.totalArea > 0 ? total / o.totalArea : 0 };
}

export function computeYield(producedArea: number, leftoverArea: number, wasteKg: number): number {
  const wasteArea = wasteKg / 50; // demo density: 50 kg ≈ 1 sq.ft of scrap
  const denom = producedArea + leftoverArea + wasteArea;
  return denom > 0 ? Math.round((producedArea / denom) * 1000) / 10 : 0;
}

export function stockValuation(rows: string[][], ratePerSqFt = 120): number {
  const total = rows.filter(r => r[5] === "Available").reduce((sum, r) => {
    const storedCost = parseFloat((r[11] ?? "").replace(/[^0-9.-]/g, ""));
    if (r[11] && Number.isFinite(storedCost) && storedCost >= 0) return sum + storedCost;
    const storedRate = parseFloat((r[12] ?? "").replace(/[^0-9.-]/g, ""));
    const rate = Number.isFinite(storedRate) && storedRate > 0 ? storedRate : ratePerSqFt;
    const nums = (r[3] ?? "").match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    return sum + (nums.length >= 2 ? nums[0] * nums[1] * rate : 0);
  }, 0);
  return Math.round((total + Number.EPSILON) * 100) / 100;
}

// ---- v0.6 approvals + granular permissions ----
export type ProductionCostSnapshot = { blockCost: number; processingCost: number; totalCost: number; slabCount: number; totalArea: number; machineCost: number; electricityCost: number; labourCost: number; wastageCost: number };
export type Approval = { id: string; type: string; entity: string; detail: string; status: string; at: string; productionCost?: ProductionCostSnapshot; inventoryTransfer?: StockTransferSnapshot; inventoryAdjustment?: StockAdjustmentSnapshot };

export function readApprovals(storage?: Pick<Storage, "getItem">): Approval[] {
  try {
    const target = storage ?? localStorage;
    const raw = target.getItem("stonexa-approvals-v1");
    if (hasCorruptFinanceStorage(raw, "approvals")) return [];
    return raw === null ? [] : JSON.parse(raw) as Approval[];
  } catch { return []; }
}

export function createApprovalWithChanges(
  type: string,
  entity: string,
  detail: string,
  changes: Record<string, string>,
  productionCost?: ProductionCostSnapshot,
  inventoryTransfer?: StockTransferSnapshot,
  inventoryAdjustment?: StockAdjustmentSnapshot,
): boolean {
  try {
    if (hasCorruptFinanceStorage(localStorage.getItem("stonexa-approvals-v1"), "approvals")) return false;
    if (Object.prototype.hasOwnProperty.call(changes, "stonexa-approvals-v1")) return false;
    const list = readApprovals();
    const existingIndex = list.findIndex(a => a.type === type && a.entity === entity && a.status === "Pending");
    if (existingIndex >= 0) {
      list[existingIndex] = {
        ...list[existingIndex],
        detail,
        ...(productionCost ? { productionCost } : {}),
        ...(inventoryTransfer ? { inventoryTransfer } : {}),
        ...(inventoryAdjustment ? { inventoryAdjustment } : {}),
      };
    } else {
      list.push({
        id: `APR-${Date.now()}`, type, entity, detail, status: "Pending", at: new Date().toISOString(),
        ...(productionCost ? { productionCost } : {}),
        ...(inventoryTransfer ? { inventoryTransfer } : {}),
        ...(inventoryAdjustment ? { inventoryAdjustment } : {}),
      });
    }
    commitStorageTransaction(localStorage, { ...changes, "stonexa-approvals-v1": JSON.stringify(list.slice(-100)) }, "approval.create", entity);
    return true;
  } catch { return false; }
}

export function createApproval(type: string, entity: string, detail: string, productionCost?: ProductionCostSnapshot, inventoryTransfer?: StockTransferSnapshot, inventoryAdjustment?: StockAdjustmentSnapshot): boolean {
  return createApprovalWithChanges(type, entity, detail, {}, productionCost, inventoryTransfer, inventoryAdjustment);
}

export function setApprovalStatus(id: string, status: string): boolean {
  try {
    if (hasCorruptFinanceStorage(localStorage.getItem("stonexa-approvals-v1"), "approvals")) return false;
    const list = readApprovals();
    if (!list.some(approval => approval.id === id)) return false;
    localStorage.setItem("stonexa-approvals-v1", JSON.stringify(list.map(a => a.id === id ? { ...a, status } : a)));
    return true;
  } catch { return false; }
}

export function paymentApprovalFor(vals: string[]): { type: string; entity: string; detail: string } | null {
  const amount = parseFloat((vals[3] ?? "").replace(/[^0-9.-]/g, "")) || 0;
  if (!/payment|expense/i.test(vals[2] ?? "") || amount <= 100000) return null;
  return { type: "Payment approval", entity: vals[0] || "", detail: vals[3] || "" };
}

export function ledgerRowForVoucher(rows: string[][], voucher: string[]): string[] | null {
  const voucherId = (voucher[0] ?? "").trim();
  const party = (voucher[1] ?? "").trim();
  const tx = (voucher[2] ?? "").trim();
  const amount = parseFloat((voucher[3] ?? "").replace(/[^0-9.-]/g, "")) || 0;
  if (!party || !Number.isFinite(amount) || amount <= 0) return null;
  if (voucherId && rows.some(row => row[6] === voucherId)) return null;

  const lower = tx.toLocaleLowerCase();
  const isReversal = /\b(reversal|reversed|void|cancelled)\b/.test(lower);
  const isReceipt = /receipt|received from customer/.test(lower);
  const isExpense = /expense|salary|payroll|utility|maintenance/.test(lower);
  const isOwnTruckReclassification = /own truck freight expense reclassification/.test(lower);
  const isAdvancePayment = /advance payment/.test(lower);
  const isPayment = /payment|paid|settlement/.test(lower);
  const isSale = /sales invoice|customer invoice|invoice raised/.test(lower);
  const head = isReceipt || isSale ? `${party} (Debtor)` : isExpense ? `${party} (Expense)` : isAdvancePayment ? `${party} (Advance)` : `${party} (Creditor)`;
  const normalSide: "debit" | "credit" = head.endsWith("(Creditor)") ? "credit" : "debit";

  // Debtors increase on debit and reduce on receipt/credit. Creditors increase on
  // credit (bill) and reduce on debit (payment). Expenses normally increase on debit.
  let side: "debit" | "credit";
  if (isOwnTruckReclassification) side = isReversal ? "debit" : "credit";
  else {
    if (isReceipt) side = "credit";
    else if (isAdvancePayment) side = "debit";
    else if (isExpense || isPayment) side = "debit";
    else if (isSale) side = "debit";
    else side = "credit";
    if (isReversal) side = side === "debit" ? "credit" : "debit";
  }

  const previous = rows.filter(row => row[1] === head);
  const last = previous[previous.length - 1];
  const storedSigned = last?.[7];
  const legacyBalance = parseFloat((last?.[4] ?? "").replace(/[^0-9.-]/g, "")) || 0;
  const legacyDebit = parseFloat((last?.[2] ?? "").replace(/[^0-9.-]/g, "")) || 0;
  const legacyCredit = parseFloat((last?.[3] ?? "").replace(/[^0-9.-]/g, "")) || 0;
  const lastBalance = storedSigned !== undefined
    ? (parseFloat(storedSigned) || 0)
    : legacyBalance * ((normalSide === "debit" ? legacyDebit >= legacyCredit : legacyCredit >= legacyDebit) ? 1 : -1);
  const movement = side === normalSide ? amount : -amount;
  const balance = Math.round((lastBalance + movement) * 100) / 100;
  const fmt = (value: number) => "₹" + (Math.round(value * 100) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return [voucher[5] ?? "—", head, side === "debit" ? fmt(amount) : "—", side === "credit" ? fmt(amount) : "—", fmt(Math.abs(balance)), "Pending", voucherId, String(balance)];
}

/** Records with posted stock/financial effects cannot be hard-deleted from their source module. */
export function isDownstreamLockedRecord(page: string, row: string[]): boolean {
  const status = (value: string | undefined) => (value ?? "").trim().toLocaleLowerCase();
  if (page === "sales") return status(row[4]) === "dispatched";
  if (page === "quality") return ["approved", "passed", "pass", "rework", "rejected"].includes(status(row[4]));
  if (page === "polishing") return ["completed", "passed"].includes(status(row[5]));
  if (page === "accounting") return status(row[6]) === "posted";
  if (page === "payroll") return status(row[5]) === "paid";
  if (page === "invoices") return ["issued", "paid"].includes(status(row[3]));
  if (page === "stockTransfer") return ["pending", "approved", "rejected"].includes(status(row[6]));
  if (page === "stockAdjustment") return ["pending", "approved", "rejected", "posted"].includes(status(row[5]));
  return false;
}

export function canDo(role: Role, page: string, action: "view" | "add" | "edit" | "delete" | "approve"): boolean {
  const financeAndAdmin = ["accounting", "purchase", "sales", "quotations", "invoices", "payroll", "ledger", "gst", "costing", "costReconciliation", "blockCosting", "supplierBills", "users", "roles", "company", "branches", "settings", "auditLog"];
  const transactionPages = ["accounting", "ledger", "invoices", "sales", "payroll", "gst", "supplierBills", "dispatch", "quotations", "enquiries", "quality", "polishing", "stockAdjustment", "stockTransfer"];
  if (action === "approve") return role === "owner" || role === "supervisor";
  if (page === "stockMovements") return action === "view";
  // Financial/operational records with downstream effects are not hard-deleted in
  // the browser demo. Use a reversal/archive workflow rather than orphaning entries.
  if (action === "delete") return role === "owner" && !transactionPages.includes(page);
  if (role === "owner") return true;
  if (role === "supervisor") return financeAndAdmin.includes(page) ? action === "view" : true;
  if (action === "view" && ["polishing", "edgeCutting"].includes(page)) return true;
  return page === "polishing" && ["add", "edit"].includes(action);
}

export function downloadCsv(filename: string, headers: string[], rows: string[][]): void {
  try {
    const csv = "\uFEFF" + buildCsv([headers, ...rows]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { /* export unavailable */ }
}

export const TREND_TARGET = 3000;

export function buildTrend(values: number[]) {
  const scaleMax = Math.max(TREND_TARGET, Math.ceil(Math.max(...values) / 1000) * 1000);
  const points = values.map((v, i) => [Math.round((i * 700) / Math.max(1, values.length - 1)), Math.round(210 - (v / scaleMax) * 180)] as const);
  const targetY = Math.round(210 - (TREND_TARGET / scaleMax) * 180);
  const yLabels = [1, 0.8, 0.6, 0.4, 0.2, 0].map(f => { const v = scaleMax * f; return v === 0 ? "0" : `${Number.isInteger(v / 1000) ? v / 1000 : (v / 1000).toFixed(1)}K`; });
  const line = points.map(([x, y], i) => {
    if (i === 0) return `M${x} ${y}`;
    const [px, py] = points[i - 1];
    const [ox, oy] = points[i - 2] ?? points[i - 1];
    const [nx, ny] = points[i + 1] ?? [x, y];
    return `C${Math.round(px + (x - ox) / 6)} ${Math.round(py + (y - oy) / 6)} ${Math.round(x - (nx - px) / 6)} ${Math.round(y - (ny - py) / 6)} ${x} ${y}`;
  }).join(" ");
  return { points, line, area: `${line} L700 230 L0 230 Z`, scaleMax, targetY, yLabels };
}
