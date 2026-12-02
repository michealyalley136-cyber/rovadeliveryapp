"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { formatGhs } from "@/lib/money";
import {
  advanceRestaurantOrder,
  foodRestaurants,
  menuItems,
  parseFoodDemoState,
  setMenuAvailability,
  setRestaurantBusy,
  setRestaurantOpen,
  type FoodOrder,
  type FulfillmentStatus,
} from "@/lib/food-demo";
import {
  getFoodDemoServerSnapshot,
  getFoodDemoSnapshot,
  mutateFoodDemo,
  resetFoodDemoState,
  subscribeFoodDemo,
} from "@/lib/food-demo-store";

type RestaurantView = "dashboard" | "orders" | "menu" | "finance" | "onboarding";

function useFoodDemo() {
  const snapshot = useSyncExternalStore(subscribeFoodDemo, getFoodDemoSnapshot, getFoodDemoServerSnapshot);
  return parseFoodDemoState(snapshot);
}

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
    orders: "M5 4h14v17H5zM8 8h8M8 12h8M8 16h5",
    menu: "M4 5h16v14H4zM8 9h8M8 13h8M8 17h5",
    stock: "M4 7h16v13H4zM8 7V4h8v3M9 12h6",
    store: "M4 9h16l-1 11H5zM6 9l2-5h8l2 5M9 13h6",
    promo: "M12 4h8v8L12 20 4 12zM16.5 7.5h.01",
    star: "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
    chart: "M5 20V10M12 20V4M19 20v-7",
    wallet: "M3 6h16a2 2 0 0 1 2 2v11H3a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h14M16 12h5",
    users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
    branch: "M6 3v4M18 3v4M4 7h16v13H4zM8 11h8M8 15h5",
    settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 12l2-1-2-4-2 .5L15 6l-.5-2h-5L9 6 7 7.5 5 7l-2 4 2 1-2 1 2 4 2-.5L9 18l.5 2h5l.5-2 2-1.5 2 .5 2-4-2-1",
    search: "m21 21-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
    bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
    plus: "M12 5v14M5 12h14",
    arrow: "M5 12h14m-5-5 5 5-5 5",
    clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
    close: "m6 6 12 12M18 6 6 18",
    check: "m5 12 4 4L19 6",
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] ?? paths.home} /></svg>;
}

function RestaurantPhoto({ src, label, className = "" }: { src: string; label: string; className?: string }) {
  return <div className={`restaurant-photo ${className}`} role="img" aria-label={label} style={{ backgroundImage: `url("${src}")` }} />;
}

function RestaurantSidebar({ view }: { view: RestaurantView }) {
  const links = [
    { href: "/restaurant", label: "Dashboard", icon: "home", view: "dashboard" },
    { href: "/restaurant/orders", label: "Live orders", icon: "orders", view: "orders" },
    { href: "/restaurant/menu", label: "Menu management", icon: "menu", view: "menu" },
    { href: "/restaurant/menu#availability", label: "Inventory & availability", icon: "stock" },
    { href: "/restaurant#storefront", label: "Storefront", icon: "store" },
    { href: "/restaurant#promotions", label: "Promotions", icon: "promo" },
    { href: "/restaurant#reviews", label: "Customer reviews", icon: "star" },
    { href: "/restaurant/finance", label: "Analytics & finance", icon: "chart", view: "finance" },
    { href: "/restaurant/finance", label: "Wallet & payouts", icon: "wallet" },
    { href: "/restaurant#staff", label: "Staff management", icon: "users" },
    { href: "/restaurant/onboarding", label: "Branches & onboarding", icon: "branch", view: "onboarding" },
  ];
  return (
    <aside className="restaurant-sidebar">
      <Link className="restaurant-logo" href="/restaurant"><span>R</span><div><strong>ROVA</strong><small>RESTAURANT</small></div></Link>
      <div className="restaurant-switcher"><span>NJ</span><div><strong>Nima Jollof House</strong><small>Accra Central · Fictional demo</small></div><button aria-label="Switch branch">⌄</button></div>
      <nav aria-label="Restaurant partner navigation">{links.map((link) => <Link href={link.href} className={view === link.view ? "active" : ""} key={link.label}><Icon name={link.icon} /><span>{link.label}</span>{link.label === "Live orders" && <i>2</i>}</Link>)}</nav>
      <div className="restaurant-sidebar-bottom"><Link href="/restaurant#support">Support</Link><Link href="/restaurant#settings">Settings</Link><Link href="/food">Preview customer view ↗</Link><Link href="/customer">ROVA transport</Link></div>
    </aside>
  );
}

function RestaurantHeader({ view }: { view: RestaurantView }) {
  const demo = useFoodDemo();
  const restaurant = foodRestaurants[0];
  const [sound, setSound] = useState(false);
  const open = demo.restaurantOpen[restaurant.id] ?? true;
  return (
    <header className="restaurant-header">
      <div><small>ROVA RESTAURANT PORTAL</small><strong>{view === "dashboard" ? "Good afternoon, Nima Jollof House" : view[0].toUpperCase() + view.slice(1)}</strong></div>
      <label><Icon name="search" /><input placeholder="Search orders, meals or staff" /></label>
      <button className={sound ? "active" : ""} onClick={() => setSound(!sound)} aria-label={`${sound ? "Disable" : "Enable"} order sounds`}>♫</button>
      <button className="restaurant-header-bell" aria-label="Notifications"><Icon name="bell" /><i /></button>
      <button className={`restaurant-open-toggle ${open ? "open" : ""}`} onClick={() => mutateFoodDemo((state) => setRestaurantOpen(state, restaurant.id, !open))}><span />{open ? "Open" : "Closed"}</button>
      <button className="restaurant-profile"><span>AM</span><small>Owner</small></button>
    </header>
  );
}

function RestaurantDemoBanner() {
  return <div className="restaurant-demo-banner"><span>FICTIONAL RESTAURANT DEMO</span><p>All orders, sales, staff, payouts and customers below are simulated. No payment or dispatch action is connected.</p></div>;
}

function MetricCard({ label, value, note, accent }: { label: string; value: string; note: string; accent?: string }) {
  return <article className={`restaurant-metric ${accent ?? ""}`}><span>{label}</span><strong>{value}</strong><small>{note}</small></article>;
}

function DashboardView() {
  const demo = useFoodDemo();
  const restaurant = foodRestaurants[0];
  const orders = demo.orders.filter((order) => order.restaurantId === restaurant.id);
  const [message, setMessage] = useState("");
  const activeOrders = orders.filter((order) => order.fulfillmentStatus !== "READY_FOR_PICKUP").length;
  const gross = orders.reduce((sum, order) => sum + order.subtotalPesewas, 0);
  const busy = demo.restaurantBusy[restaurant.id] ?? false;
  return (
    <>
      <div className="restaurant-page-title"><div><small>WEDNESDAY · 2 DECEMBER 2026</small><h1>Restaurant overview</h1><p>Monitor the fictional kitchen, menu and demo settlement in one place.</p></div><button className={`restaurant-busy ${busy ? "active" : ""}`} onClick={() => mutateFoodDemo((state) => setRestaurantBusy(state, restaurant.id, !busy))}>{busy ? "Busy mode on" : "Set busy mode"}</button></div>
      <div className="restaurant-metrics"><MetricCard label="Orders today" value={String(orders.length)} note="↑ 12% demo trend" accent="orange" /><MetricCard label="Pending" value={String(activeOrders)} note="Needs kitchen attention" /><MetricCard label="Preparing" value={String(orders.filter((order) => order.fulfillmentStatus === "PREPARING").length)} note="Average 18 min" /><MetricCard label="Completed" value={String(orders.filter((order) => order.deliveryStatus === "DELIVERED").length)} note="Demo delivery only" /><MetricCard label="Gross demo sales" value={formatGhs(gross)} note="Fictional frontend figures" /><MetricCard label="Customer rating" value="4.8" note="218 fictional reviews" /></div>
      <div className="restaurant-overview-grid">
        <section className="restaurant-panel restaurant-live-panel"><div className="restaurant-panel-heading"><div><small>LIVE KITCHEN</small><h2>Orders needing attention</h2></div><Link href="/restaurant/orders">Open order board<Icon name="arrow" /></Link></div><div className="restaurant-order-table"><div className="restaurant-order-table-head"><span>Order</span><span>Items</span><span>Payment</span><span>Prep</span><span>Status</span></div>{orders.slice(0, 4).map((order) => <OrderTableRow key={order.id} order={order} act={(id) => actOnOrder(id, setMessage)} />)}{!orders.length && <div className="restaurant-empty">No fictional orders yet.</div>}</div>{message && <p className="restaurant-toast" role="status">{message}</p>}</section>
        <section className="restaurant-panel restaurant-sales-panel"><div className="restaurant-panel-heading"><div><small>SALES OVERVIEW</small><h2>GH₵1,248.00</h2></div><span>7 days</span></div><div className="restaurant-chart" aria-label="Fictional weekly sales chart"><i style={{ height: "38%" }} /><i style={{ height: "53%" }} /><i style={{ height: "45%" }} /><i style={{ height: "70%" }} /><i style={{ height: "58%" }} /><i style={{ height: "86%" }} /><i style={{ height: "74%" }} /></div><div className="restaurant-chart-labels"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div></section>
      </div>
      <div className="restaurant-overview-grid lower">
        <section className="restaurant-panel"><div className="restaurant-panel-heading"><div><small>MENU PERFORMANCE</small><h2>Top-selling meals</h2></div></div>{menuItems.filter((item) => item.restaurantId === restaurant.id).slice(0, 3).map((item, index) => <div className="restaurant-top-meal" key={item.id}><span>{index + 1}</span><RestaurantPhoto src={item.image} label={item.name} /><div><strong>{item.name}</strong><small>{28 - index * 6} fictional orders</small></div><b>{formatGhs(item.pricePesewas * (28 - index * 6))}</b></div>)}</section>
        <section className="restaurant-panel"><div className="restaurant-panel-heading"><div><small>OPERATIONS</small><h2>Attention needed</h2></div></div><div className="restaurant-attention"><span className="amber" /><div><strong>Banku & Grilled Tilapia</strong><small>3 demo portions remaining</small></div><Link href="/restaurant/menu">Review stock</Link></div><div className="restaurant-attention"><span className="green" /><div><strong>Next payout preview</strong><small>Wednesday · GH₵842.00 fictional</small></div><Link href="/restaurant/finance">View</Link></div><div className="restaurant-attention"><span className="orange" /><div><strong>Opening hours</strong><small>Today 10:00–22:00</small></div><button>Edit</button></div></section>
      </div>
      <div className="restaurant-reviews" id="reviews"><div><small>RECENT DEMO REVIEW</small><blockquote>“The jollof arrived hot and the portions were generous.”</blockquote><span>Akosua D. · ★★★★★</span></div><div><small>UPCOMING PAYOUT</small><strong>GH₵842.00</strong><span>Fictional example · Wednesday</span></div></div>
    </>
  );
}

function actOnOrder(orderId: string, setMessage: (message: string) => void) {
  try {
    mutateFoodDemo((state) => advanceRestaurantOrder(state, orderId));
    setMessage("Order moved to the next authorized restaurant stage.");
  } catch (reason) {
    setMessage(reason instanceof Error ? reason.message : "Could not update the demo order.");
  }
}

const fulfillmentLabels: Record<FulfillmentStatus, string> = {
  NEW: "New order",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  READY_FOR_PICKUP: "Ready for pickup",
};

function nextActionLabel(status: FulfillmentStatus) {
  return {
    NEW: "Accept order",
    ACCEPTED: "Start preparing",
    PREPARING: "Mark ready",
    READY_FOR_PICKUP: "Ready",
  }[status];
}

function orderPreparationMinutes(order: FoodOrder) {
  return Math.max(
    3,
    Math.round(
      (new Date(order.estimatedReadyAt).getTime() - new Date(order.createdAt).getTime())
      / 60_000,
    ),
  );
}

function OrderTableRow({ order, act }: { order: FoodOrder; act: (id: string) => void }) {
  return <div className="restaurant-order-row"><span><strong>{order.reference}</strong><small>{new Date(order.createdAt).toLocaleTimeString("en-GH", { timeZone: "Africa/Accra", hour: "2-digit", minute: "2-digit" })}</small></span><span>{order.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}</span><span><b className="simulated-payment">SIMULATED</b><small>{formatGhs(order.totalPesewas)}</small></span><span>{orderPreparationMinutes(order)} min</span><span><button className="restaurant-order-action" disabled={order.fulfillmentStatus === "READY_FOR_PICKUP"} onClick={() => act(order.id)}>{nextActionLabel(order.fulfillmentStatus)}</button><small>{fulfillmentLabels[order.fulfillmentStatus]}</small></span></div>;
}

function OrdersView() {
  const demo = useFoodDemo();
  const [layout, setLayout] = useState<"kanban" | "table">("kanban");
  const [message, setMessage] = useState("");
  const orders = demo.orders.filter((order) => order.restaurantId === foodRestaurants[0].id);
  const columns: Array<{ status: FulfillmentStatus; title: string; className: string }> = [
    { status: "NEW", title: "New orders", className: "new" },
    { status: "ACCEPTED", title: "Accepted", className: "accepted" },
    { status: "PREPARING", title: "Preparing", className: "preparing" },
    { status: "READY_FOR_PICKUP", title: "Ready for pickup", className: "ready" },
  ];
  return (
    <>
      <div className="restaurant-page-title"><div><small>KITCHEN DISPLAY</small><h1>Live orders</h1><p>Accept, prepare and authorize pickup. Delivery completion is not a restaurant action.</p></div><div className="restaurant-view-toggle"><button className={layout === "kanban" ? "active" : ""} onClick={() => setLayout("kanban")}>Board</button><button className={layout === "table" ? "active" : ""} onClick={() => setLayout("table")}>Table</button></div></div>
      {message && <p className="restaurant-toast" role="status">{message}</p>}
      {layout === "kanban" ? <div className="restaurant-kanban">{columns.map((column) => <section className={column.className} key={column.status}><header><div><span /><h2>{column.title}</h2></div><b>{orders.filter((order) => order.fulfillmentStatus === column.status).length}</b></header>{orders.filter((order) => order.fulfillmentStatus === column.status).map((order) => <KitchenOrderCard order={order} act={(id) => actOnOrder(id, setMessage)} key={order.id} />)}{!orders.some((order) => order.fulfillmentStatus === column.status) && <div className="restaurant-empty-column">No orders in this stage</div>}</section>)}</div> : <section className="restaurant-panel"><div className="restaurant-order-table wide"><div className="restaurant-order-table-head"><span>Order</span><span>Items</span><span>Payment</span><span>Prep</span><span>Status</span></div>{orders.map((order) => <OrderTableRow order={order} act={(id) => actOnOrder(id, setMessage)} key={order.id} />)}</div></section>}
      <div className="restaurant-kitchen-footer"><span><i /> Kitchen display synchronized through local demo storage</span><button onClick={() => setMessage("Incoming order sound setting changed in this prototype only.")}>Sound controls ♫</button></div>
    </>
  );
}

function KitchenOrderCard({ order, act }: { order: FoodOrder; act: (id: string) => void }) {
  return <article className="restaurant-kitchen-card"><div><small>{order.reference}</small><strong>{orderPreparationMinutes(order)} min</strong></div><h3>{order.customerName}</h3><ul>{order.items.map((item) => <li key={item.id}><b>{item.quantity}×</b><span>{item.name}{item.optionNames.length > 0 && <small>+ {item.optionNames.join(", ")}</small>}</span></li>)}</ul><div className="restaurant-special"><small>SPECIAL INSTRUCTIONS</small><p>{order.deliveryInstructions || "None"}</p></div><div className="restaurant-order-badges"><span>{order.paymentStatus}</span><span>{order.deliveryStatus.replaceAll("_", " ").toLowerCase()}</span></div><button disabled={order.fulfillmentStatus === "READY_FOR_PICKUP"} onClick={() => act(order.id)}>{nextActionLabel(order.fulfillmentStatus)}<Icon name="arrow" /></button></article>;
}

function MenuView() {
  const demo = useFoodDemo();
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const restaurantItems = menuItems.filter((item) => item.restaurantId === foodRestaurants[0].id && item.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <>
      <div className="restaurant-page-title"><div><small>MENU MANAGEMENT</small><h1>Your menu</h1><p>Availability changes are shared with the customer demo immediately.</p></div><button className="restaurant-primary" onClick={() => setMessage("Meal creation is a preview-only action in Phase 1.")}><Icon name="plus" />Add menu item</button></div>
      <div className="restaurant-menu-toolbar"><label><Icon name="search" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search menu" /></label><button>Categories</button><button>Sort by popularity</button><button>Branch availability</button></div>
      {message && <p className="restaurant-toast" role="status">{message}</p>}
      <section className="restaurant-menu-grid" id="availability">{restaurantItems.map((item) => <article key={item.id}><RestaurantPhoto src={item.image} label={item.name} /><div><span>{item.category}</span><h2>{item.name}</h2><p>{item.description}</p><div className="restaurant-menu-meta"><strong>{formatGhs(item.pricePesewas)}</strong><span>{item.preparationMinutes} min</span></div><small>{item.allergens.join(", ") || "No declared allergens"} · {item.options.length} extras</small><div className="restaurant-menu-actions"><button onClick={() => setMessage(`${item.name} opened in a future edit flow. Phase 1 preserves the current demo item.`)}>Edit</button><button onClick={() => setMessage(`${item.name} duplication previewed. Historical orders are preserved.`)}>Duplicate</button><button className={`restaurant-stock-toggle ${(demo.menuAvailability[item.id] ?? true) ? "available" : ""}`} onClick={() => { mutateFoodDemo((state) => setMenuAvailability(state, item.id, !(state.menuAvailability[item.id] ?? true))); setMessage(`${item.name} availability updated in the shared demo.`); }}>{(demo.menuAvailability[item.id] ?? true) ? "Available" : "Sold out"}</button></div></div></article>)}</section>
      <section className="restaurant-panel restaurant-menu-notice"><div><small>SAFE MENU HISTORY</small><h2>Order-time snapshots preserve historical prices.</h2><p>This prototype never edits the item records embedded in a previous demo order. A production service must perform server-side price, modifier and inventory validation.</p></div><button onClick={() => setMessage("Availability schedule preview opened.")}>Schedule availability</button></section>
    </>
  );
}

function FinanceView() {
  const demo = useFoodDemo();
  const [period, setPeriod] = useState("This week");
  const restaurantOrders = demo.orders.filter((order) => order.restaurantId === foodRestaurants[0].id);
  const gross = restaurantOrders.reduce((sum, order) => sum + order.subtotalPesewas, 0);
  const commission = Math.round(gross * 0.12);
  const net = gross - commission;
  return (
    <>
      <div className="restaurant-page-title"><div><small>FICTIONAL FINANCE</small><h1>Finance & analytics</h1><p>Frontend examples only. No balance or transaction is authoritative.</p></div><select value={period} onChange={(event) => setPeriod(event.target.value)}><option>This week</option><option>This month</option><option>Last 30 days</option></select></div>
      <div className="restaurant-finance-metrics"><MetricCard label="Gross food sales" value={formatGhs(gross)} note="Fictional browser demo" accent="orange" /><MetricCard label="Restaurant discounts" value="GH₵32.00" note="Demo-funded promotions" /><MetricCard label="ROVA commission" value={formatGhs(commission)} note="Illustrative 12% — not a policy" /><MetricCard label="Net earnings" value={formatGhs(net)} note="Demo calculation only" /><MetricCard label="Available settlement" value="GH₵842.00" note="No real balance" /><MetricCard label="Next payout" value="Wed, 9 Dec" note="Schedule is illustrative" /></div>
      <div className="restaurant-finance-grid"><section className="restaurant-panel"><div className="restaurant-panel-heading"><div><small>{period.toUpperCase()}</small><h2>Sales performance</h2></div><button>Export CSV preview</button></div><div className="restaurant-chart large"><i style={{ height: "35%" }} /><i style={{ height: "50%" }} /><i style={{ height: "42%" }} /><i style={{ height: "67%" }} /><i style={{ height: "60%" }} /><i style={{ height: "83%" }} /><i style={{ height: "74%" }} /></div><div className="restaurant-chart-labels"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div></section><section className="restaurant-panel restaurant-settlement-card"><small>SETTLEMENT PREVIEW</small><h2>ROVA payout</h2><strong>GH₵842.00</strong><div><span>Status</span><b>Demo only</b></div><div><span>Scheduled</span><b>Wednesday 15:00</b></div><div><span>Commission rate</span><b>Agreement-dependent</b></div><p>Production figures require immutable journals, provider reconciliation and the approved FIN-002C.1 design.</p><button>Download statement preview</button></section></div>
      <section className="restaurant-panel"><div className="restaurant-panel-heading"><div><small>TRANSACTION HISTORY</small><h2>Fictional transactions</h2></div><button>Filters</button></div><div className="restaurant-finance-table"><div><span>Reference</span><span>Type</span><span>Description</span><span>Date</span><span>Amount</span><span>Status</span></div>{restaurantOrders.map((order) => <div key={order.id}><span>{order.reference}</span><span>Food sale</span><span>{order.restaurantName}</span><span>{new Date(order.createdAt).toLocaleDateString("en-GH")}</span><span>{formatGhs(order.subtotalPesewas)}</span><span>Demo only</span></div>)}</div></section>
    </>
  );
}

function OnboardingView() {
  const [submitted, setSubmitted] = useState(false);
  const [businessType, setBusinessType] = useState("Restaurant");
  return (
    <>
      <div className="restaurant-page-title"><div><small>RESTAURANT PARTNER APPLICATION</small><h1>Bring your kitchen to ROVA</h1><p>Fictional onboarding preview. No application or document is submitted.</p></div><span className="restaurant-onboarding-status">Draft · Demo</span></div>
      <div className="restaurant-onboarding-steps">{["Business information", "Locations & hours", "Documents", "Review"].map((item, index) => <div className={index === 0 ? "active" : ""} key={item}><span>{index + 1}</span>{item}</div>)}</div>
      <form className="restaurant-onboarding-card" onSubmit={(event) => { event.preventDefault(); setSubmitted(true); }}>
        <section><small>BUSINESS TYPE</small><h2>Tell us about your kitchen</h2><div className="restaurant-business-types">{["Restaurant", "Chop bar", "Bakery", "Beverage shop", "Cloud kitchen", "Catering"].map((type) => <button type="button" className={businessType === type ? "active" : ""} onClick={() => setBusinessType(type)} key={type}>{type}</button>)}</div><div className="restaurant-onboarding-fields"><label><span>Registered or trading name</span><input required placeholder="Nima Jollof House" /></label><label><span>Business telephone</span><input required inputMode="tel" placeholder="+233 24 000 0000" /></label><label><span>Email address</span><input required type="email" placeholder="demo@fictional.example" /></label><label><span>Number of branches</span><input required type="number" min="1" defaultValue="1" /></label><label className="full"><span>Business location</span><input required placeholder="Neighbourhood, city and GhanaPost GPS reference" /></label><label className="full"><span>Cuisine type</span><input required placeholder="Ghanaian, grills, bakery..." /></label></div></section>
        <aside><small>WHAT HAPPENS NEXT</small><h2>ROVA review is required</h2><ol><li>Fictional application draft</li><li>Administrative review</li><li>Configurable document requirements</li><li>Approval before real orders</li></ol><div className="restaurant-privacy-note"><strong>Private documents</strong><p>Upload infrastructure is not active. Regulatory requirements must be configured after legal and compliance review.</p></div></aside>
        <div className="restaurant-onboarding-actions"><button type="button" onClick={() => resetFoodDemoState()}>Reset food demo</button><button className="restaurant-primary" type="submit">Continue demo<Icon name="arrow" /></button></div>{submitted && <p className="restaurant-toast" role="status">Demo draft validated locally. Nothing was submitted or persisted.</p>}
      </form>
    </>
  );
}

export function RestaurantPartnerExperience({ view }: { view: RestaurantView }) {
  return (
    <main className="restaurant-app">
      <RestaurantSidebar view={view} />
      <div className="restaurant-shell">
        <RestaurantHeader view={view} />
        <div className="restaurant-content">
          <RestaurantDemoBanner />
          {view === "dashboard" && <DashboardView />}
          {view === "orders" && <OrdersView />}
          {view === "menu" && <MenuView />}
          {view === "finance" && <FinanceView />}
          {view === "onboarding" && <OnboardingView />}
        </div>
        <nav className="restaurant-mobile-nav"><Link href="/restaurant"><Icon name="home" />Home</Link><Link href="/restaurant/orders"><Icon name="orders" />Orders</Link><Link href="/restaurant/menu"><Icon name="menu" />Menu</Link><Link href="/restaurant/finance"><Icon name="chart" />Finance</Link><Link href="/restaurant/onboarding"><Icon name="branch" />Account</Link></nav>
      </div>
    </main>
  );
}
