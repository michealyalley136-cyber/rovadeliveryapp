"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { formatGhs } from "@/lib/money";
import {
  advanceDemoDelivery,
  addCartItem,
  calculateCartTotals,
  cartLineTotal,
  foodCategories,
  foodRestaurants,
  getRestaurant,
  menuItems,
  parseFoodDemoState,
  placeDemoOrder,
  updateCartQuantity,
  type CartItem,
  type MenuItem,
} from "@/lib/food-demo";
import {
  getFoodDemoServerSnapshot,
  getFoodDemoSnapshot,
  mutateFoodDemo,
  subscribeFoodDemo,
} from "@/lib/food-demo-store";

type CustomerView = "home" | "restaurants" | "storefront" | "checkout" | "orders" | "tracking";

function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
    search: "m21 21-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
    bag: "M6 8h12l1 13H5L6 8Zm3 0V6a3 3 0 0 1 6 0v2",
    heart: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8",
    user: "M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10",
    pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0zM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
    bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    close: "m6 6 12 12M18 6 6 18",
    chevron: "m9 5 7 7-7 7",
    clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
    wallet: "M3 6h16a2 2 0 0 1 2 2v11H3a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h14M16 12h5",
    check: "m5 12 4 4L19 6",
    bike: "M5 17a3 3 0 1 0 0 .1M19 17a3 3 0 1 0 0 .1M8 17l4-7 4 7M12 10H8M10 7h4l2 4h3",
    arrow: "M5 12h14m-5-5 5 5-5 5",
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name] ?? paths.grid} />
    </svg>
  );
}

function FoodPhoto({
  src,
  className = "",
  label,
}: {
  src: string;
  className?: string;
  label: string;
}) {
  return <div className={`food-photo ${className}`} role="img" aria-label={label} style={{ backgroundImage: `url("${src}")` }} />;
}

function useFoodDemo() {
  const snapshot = useSyncExternalStore(
    subscribeFoodDemo,
    getFoodDemoSnapshot,
    getFoodDemoServerSnapshot,
  );
  return parseFoodDemoState(snapshot);
}

function DemoBanner() {
  return <div className="food-demo-banner"><span>DEMO WORKSPACE</span> Fictional restaurants, orders and payments · No real transaction</div>;
}

function CustomerSidebar({ view }: { view: CustomerView }) {
  const links = [
    { href: "/food", icon: "home", label: "Home", active: view === "home" },
    { href: "/food/restaurants", icon: "grid", label: "Restaurants", active: view === "restaurants" || view === "storefront" },
    { href: "/food#categories", icon: "search", label: "Food categories" },
    { href: "/food#local-vendors", icon: "heart", label: "Local food" },
    { href: "/food#offers", icon: "bag", label: "Offers" },
    { href: "/food/orders", icon: "clock", label: "My orders", active: view === "orders" || view === "tracking" },
    { href: "/food#favorites", icon: "heart", label: "Favorites" },
    { href: "/food#wallet", icon: "wallet", label: "Wallet & payments" },
  ];
  return (
    <aside className="food-sidebar">
      <Link className="food-logo" href="/food">ROVA<span>Food</span></Link>
      <nav aria-label="Food customer navigation">
        {links.map((link) => <Link className={link.active ? "active" : ""} href={link.href} key={link.label}><Icon name={link.icon} /><span>{link.label}</span></Link>)}
      </nav>
      <div className="food-sidebar-bottom">
        <div className="food-promo-tile"><small>ROVA FOOD</small><strong>Local kitchens.<br />Real possibilities.</strong><p>Phase 1 is a fictional product demonstration.</p></div>
        <Link href="/customer"><Icon name="bike" /><span>Transportation</span></Link>
        <Link href="/customer"><Icon name="user" /><span>Help & support</span></Link>
      </div>
    </aside>
  );
}

function CustomerHeader() {
  return (
    <header className="food-header">
      <button type="button" className="food-location"><Icon name="pin" /><span><small>Deliver to</small>Osu, Accra</span><span aria-hidden="true">⌄</span></button>
      <label className="food-search"><Icon name="search" /><span className="sr-only">Search restaurants and meals</span><input placeholder="Search restaurants or meals" /></label>
      <button className="food-header-icon" aria-label="Notifications"><Icon name="bell" /><i /></button>
      <button className="food-profile" aria-label="Customer account"><span>AM</span><strong>Ama</strong></button>
    </header>
  );
}

function CartPanel() {
  const demo = useFoodDemo();
  const [promoCode, setPromoCode] = useState("");
  const [error, setError] = useState("");
  const totals = calculateCartTotals(demo.cart, promoCode);

  function changeQuantity(id: string, quantity: number) {
    try {
      setError("");
      mutateFoodDemo((state) => updateCartQuantity(state, id, quantity));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update the cart.");
    }
  }

  return (
    <aside className="food-cart">
      <div className="food-cart-heading"><div><small>Your order</small><h2>My cart</h2></div><span>{demo.cart.items.reduce((sum, item) => sum + item.quantity, 0)}</span></div>
      {demo.cart.restaurantName && <div className="food-cart-restaurant"><span>{demo.cart.restaurantName.slice(0, 2).toUpperCase()}</span><div><small>Ordering from</small><strong>{demo.cart.restaurantName}</strong></div></div>}
      <div className="food-cart-items">
        {!demo.cart.items.length ? <div className="food-empty"><span>🍲</span><strong>Your cart is waiting</strong><p>Add a fictional Ghanaian meal to begin.</p></div> : demo.cart.items.map((item) =>
          <CartLine item={item} key={item.id} changeQuantity={changeQuantity} />)}
      </div>
      {error && <p className="food-inline-error" role="alert">{error}</p>}
      {demo.cart.items.length > 0 && <>
        <label className="food-promo-field"><input value={promoCode} onChange={(event) => setPromoCode(event.target.value)} placeholder="Promo code" /><button type="button" onClick={() => setPromoCode(promoCode.trim())}>Apply</button></label>
        <CartSummary promoCode={promoCode} />
        <div className="food-delivery-estimate"><Icon name="clock" /><span>Estimated delivery<strong>{getRestaurant(demo.cart.restaurantId!)?.deliveryMinutes ?? 30}–{(getRestaurant(demo.cart.restaurantId!)?.deliveryMinutes ?? 30) + 10} min</strong></span></div>
        <Link className="food-primary-button food-checkout-button" href="/food/checkout">Checkout · {formatGhs(totals.totalPesewas)}<Icon name="arrow" /></Link>
      </>}
    </aside>
  );
}

function CartLine({ item, changeQuantity }: { item: CartItem; changeQuantity: (id: string, quantity: number) => void }) {
  return (
    <article className="food-cart-line">
      <FoodPhoto src={item.image} label={item.name} />
      <div><strong>{item.name}</strong><small>{item.optionNames.join(", ") || "Standard"}</small><div className="food-quantity"><button aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item.id, item.quantity - 1)}><Icon name="minus" /></button><span>{item.quantity}</span><button aria-label={`Add one ${item.name}`} onClick={() => changeQuantity(item.id, item.quantity + 1)}><Icon name="plus" /></button></div></div>
      <b>{formatGhs(cartLineTotal(item))}</b>
      <button className="food-remove" aria-label={`Remove ${item.name}`} onClick={() => changeQuantity(item.id, 0)}><Icon name="close" /></button>
    </article>
  );
}

function CartSummary({ promoCode = "", detailed = false }: { promoCode?: string; detailed?: boolean }) {
  const demo = useFoodDemo();
  const totals = calculateCartTotals(demo.cart, promoCode);
  return (
    <dl className={`food-summary ${detailed ? "food-summary-large" : ""}`}>
      <div><dt>Subtotal</dt><dd>{formatGhs(totals.subtotalPesewas)}</dd></div>
      <div><dt>Delivery fee</dt><dd>{formatGhs(totals.deliveryFeePesewas)}</dd></div>
      <div><dt>Service fee</dt><dd>{formatGhs(totals.serviceFeePesewas)}</dd></div>
      {totals.discountPesewas > 0 && <div className="food-discount"><dt>ROVA10 discount</dt><dd>−{formatGhs(totals.discountPesewas)}</dd></div>}
      <div className="food-total"><dt>Total</dt><dd>{formatGhs(totals.totalPesewas)}</dd></div>
    </dl>
  );
}

function RestaurantCard({ restaurantId, compact = false }: { restaurantId: string; compact?: boolean }) {
  const demo = useFoodDemo();
  const restaurant = getRestaurant(restaurantId)!;
  const open = demo.restaurantOpen[restaurant.id] ?? restaurant.open;
  const [saved, setSaved] = useState(false);
  return (
    <article className={`food-restaurant-card ${compact ? "compact" : ""}`}>
      <Link href={`/food/restaurant/${restaurant.id}`}>
        <FoodPhoto src={restaurant.image} label={`${restaurant.name} promotional food`} />
        {restaurant.featured && <span className="food-card-promo">{restaurant.featured}</span>}
      </Link>
      <button className={`food-favorite ${saved ? "saved" : ""}`} aria-label={`${saved ? "Remove" : "Save"} ${restaurant.name}`} onClick={() => setSaved(!saved)}><Icon name="heart" /></button>
      <Link className="food-restaurant-card-body" href={`/food/restaurant/${restaurant.id}`}>
        <div className="food-restaurant-title"><span className="food-restaurant-logo">{restaurant.logo}</span><div><h3>{restaurant.name}</h3><p>{restaurant.cuisine}</p></div>{restaurant.verified && <span className="food-verified" title="Fictional verified-partner demonstration"><Icon name="check" /></span>}</div>
        <div className="food-restaurant-meta"><span><b>★ {restaurant.rating}</b> ({restaurant.reviewCount})</span><span>{restaurant.deliveryMinutes}–{restaurant.deliveryMinutes + 10} min</span><span>{restaurant.distanceKm.toFixed(1)} km</span></div>
        <div className="food-restaurant-footer"><span>{formatGhs(restaurant.deliveryFeePesewas)} delivery</span><span className={open ? "open" : "closed"}>{open ? "Open now" : "Closed"}</span></div>
      </Link>
    </article>
  );
}

function HomeView() {
  const demo = useFoodDemo();
  const [category, setCategory] = useState("all");
  const [heroSlide, setHeroSlide] = useState(0);
  const heroes = [
    { title: "Your favourite food, delivered.", copy: "Ghanaian kitchens, everyday favourites and local flavour.", image: photoForHero(0), tag: "DISCOVER LOCAL" },
    { title: "Good food. Good mood. ROVA.", copy: "Order from fictional partners across Accra in this interactive demo.", image: photoForHero(1), tag: "ROVA FOOD DEMO" },
    { title: "From local kitchens to your doorstep.", copy: "Supporting kitchens and creating delivery opportunities.", image: photoForHero(2), tag: "MADE FOR GHANA" },
  ];
  const filteredRestaurants = foodRestaurants.filter((restaurant) => {
    if (category === "all") return true;
    return menuItems.some((item) => item.restaurantId === restaurant.id
      && item.category.toLowerCase().includes(category.replace("jollof", "jollof").replace("healthy", "healthy")));
  });
  const currentHero = heroes[heroSlide];
  return (
    <>
      <section className="food-hero">
        <FoodPhoto src={currentHero.image} label="Illustrative Ghanaian food" />
        <div className="food-hero-shade" />
        <div className="food-hero-copy"><span>{currentHero.tag}</span><h1>{currentHero.title}</h1><p>{currentHero.copy}</p><Link className="food-primary-button" href="/food/restaurants">Explore restaurants<Icon name="arrow" /></Link></div>
        <div className="food-hero-dots">{heroes.map((hero, index) => <button key={hero.tag} className={heroSlide === index ? "active" : ""} aria-label={`Show promotion ${index + 1}`} onClick={() => setHeroSlide(index)} />)}</div>
      </section>

      <section className="food-section" id="categories">
        <div className="food-section-heading"><div><small>FIND YOUR CRAVING</small><h2>What are you in the mood for?</h2></div><Link href="/food/restaurants">View all <Icon name="chevron" /></Link></div>
        <div className="food-category-row">{foodCategories.slice(0, 12).map((item) => <button className={category === item.id ? "active" : ""} key={item.id} onClick={() => setCategory(item.id)}><FoodPhoto src={item.image} label="" /><span>{item.name}</span></button>)}</div>
      </section>

      <section className="food-section">
        <div className="food-section-heading"><div><small>CLOSE TO YOU</small><h2>Nearby restaurants</h2></div><div className="food-filter-chips"><button>Nearest</button><button>Top rated</button><button>Open now</button></div></div>
        <div className="food-restaurant-grid">{(filteredRestaurants.length ? filteredRestaurants : foodRestaurants).slice(0, 3).map((restaurant) => <RestaurantCard key={restaurant.id} restaurantId={restaurant.id} />)}</div>
      </section>

      <section className="food-local-banner" id="local-vendors">
        <div><small>SUPPORTING LOCAL</small><h2>Big flavour from<br />neighbourhood kitchens.</h2><p>Discover fictional chop bars, caterers and small food vendors prepared for the ROVA Food prototype.</p><Link href="/food/restaurants">Meet local kitchens <Icon name="arrow" /></Link></div>
        <FoodPhoto src="https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=78" label="Illustrative local food spread" />
      </section>

      <section className="food-section" id="offers">
        <div className="food-section-heading"><div><small>CUSTOMER FAVOURITES</small><h2>Popular right now</h2></div></div>
        <div className="food-meal-grid">{menuItems.filter((item) => item.featured).slice(0, 3).map((item) => <MealDiscoveryCard item={item} key={item.id} />)}</div>
      </section>

      <section className="food-recent-row">
        <div><small>RECENT DEMO ORDER</small><strong>{demo.orders[0]?.restaurantName}</strong><span>{demo.orders[0]?.reference}</span></div><Link href={`/food/orders/${demo.orders[0]?.id ?? ""}`}>Track order <Icon name="arrow" /></Link>
      </section>
    </>
  );
}

function photoForHero(index: number) {
  return [
    "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1400&q=82",
    "https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=1400&q=82",
    "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1400&q=82",
  ][index];
}

function MealDiscoveryCard({ item }: { item: MenuItem }) {
  const restaurant = getRestaurant(item.restaurantId)!;
  return (
    <Link className="food-meal-discovery" href={`/food/restaurant/${item.restaurantId}`}>
      <FoodPhoto src={item.image} label={item.name} />
      <div><small>{restaurant.name}</small><h3>{item.name}</h3><p>{item.description}</p><strong>{formatGhs(item.pricePesewas)}</strong></div>
      <span><Icon name="plus" /></span>
    </Link>
  );
}

function RestaurantDiscoveryView() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const restaurants = foodRestaurants.filter((restaurant) => {
    const query = search.trim().toLowerCase();
    const matchesQuery = !query || `${restaurant.name} ${restaurant.cuisine} ${restaurant.location}`.toLowerCase().includes(query);
    const matchesFilter = filter === "All"
      || (filter === "Local food" && /Ghanaian|Local/.test(restaurant.cuisine))
      || (filter === "Top rated" && restaurant.rating >= 4.8)
      || (filter === "Offers" && restaurant.featured);
    return matchesQuery && matchesFilter;
  });
  return (
    <>
      <div className="food-page-title"><div><small>EXPLORE ACCRA</small><h1>Restaurants near you</h1><p>Fictional Ghanaian demo partners — delivery availability is simulated.</p></div></div>
      <div className="food-discovery-toolbar"><label><Icon name="search" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Restaurant, cuisine or area" /></label><button>Nearest</button><button>Fastest</button><button>Lowest fee</button></div>
      <div className="food-filter-chips large">{["All", "Local food", "Top rated", "Offers"].map((item) => <button className={filter === item ? "active" : ""} onClick={() => setFilter(item)} key={item}>{item}</button>)}</div>
      <div className="food-restaurant-grid food-wide-grid">{restaurants.map((restaurant) => <RestaurantCard restaurantId={restaurant.id} key={restaurant.id} />)}</div>
      {!restaurants.length && <div className="food-empty food-empty-card"><span>⌕</span><strong>No restaurants match that search</strong><p>Try a cuisine, neighbourhood or different filter.</p></div>}
    </>
  );
}

function StorefrontView({ restaurantId }: { restaurantId: string }) {
  const demo = useFoodDemo();
  const restaurant = getRestaurant(restaurantId);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [notice, setNotice] = useState("");
  if (!restaurant) return <NotFoundMessage label="Restaurant" />;
  const availableItems = menuItems.filter((item) => item.restaurantId === restaurant.id);
  const categories = ["All", ...new Set(availableItems.map((item) => item.category))];
  const filteredItems = availableItems.filter((item) =>
    (category === "All" || item.category === category)
    && (!search || item.name.toLowerCase().includes(search.toLowerCase())));
  const open = demo.restaurantOpen[restaurant.id] ?? restaurant.open;
  return (
    <>
      <div className="food-storefront-hero">
        <FoodPhoto src={restaurant.image} label={`${restaurant.name} illustrative cover`} />
        <div className="food-storefront-cover" />
        <Link className="food-back" href="/food/restaurants">← All restaurants</Link>
        <div className="food-storefront-summary"><span className="food-storefront-logo">{restaurant.logo}</span><div><span className={open ? "open" : "closed"}>{open ? "Open now" : "Closed"}</span><h1>{restaurant.name}</h1><p>{restaurant.description}</p><div><b>★ {restaurant.rating}</b><span>{restaurant.reviewCount} demo reviews</span><span>{restaurant.deliveryMinutes}–{restaurant.deliveryMinutes + 10} min</span><span>{formatGhs(restaurant.deliveryFeePesewas)} delivery</span></div></div></div>
      </div>
      <div className="food-storefront-info"><div><Icon name="clock" /><span><small>Opening hours today</small><strong>10:00–22:00</strong></span></div><div><Icon name="pin" /><span><small>Branch</small><strong>{restaurant.location}</strong></span></div><p>{restaurant.featured ?? "Fictional restaurant prototype"} · Illustrative partner content</p></div>
      <div className="food-storefront-toolbar"><label><Icon name="search" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${restaurant.name}'s menu`} /></label></div>
      <div className="food-menu-tabs">{categories.map((item) => <button className={category === item ? "active" : ""} onClick={() => setCategory(item)} key={item}>{item}</button>)}</div>
      {notice && <p className="food-toast" role="status">{notice}<button aria-label="Dismiss" onClick={() => setNotice("")}><Icon name="close" /></button></p>}
      <section className="food-menu-list">
        <div className="food-section-heading"><div><small>MENU</small><h2>{category === "All" ? "Customer favourites" : category}</h2></div></div>
        {filteredItems.map((item) => <article className="food-menu-item" key={item.id}>
          <FoodPhoto src={item.image} label={item.name} />
          <div><div className="food-menu-item-heading"><h3>{item.name}</h3><strong>{formatGhs(item.pricePesewas)}</strong></div><p>{item.description}</p><small>{item.preparationMinutes} min · {item.allergens.length ? `Allergens: ${item.allergens.join(", ")}` : "No declared allergens"}</small><div>{item.featured && <span>Popular</span>}{item.vegetarian && <span>Vegetarian</span>}{demo.menuAvailability[item.id] === false && <span className="sold-out">Sold out</span>}</div></div>
          <button className="food-add-button" disabled={!open || demo.menuAvailability[item.id] === false} aria-label={`Customize ${item.name}`} onClick={() => setSelectedItem(item)}><Icon name="plus" /></button>
        </article>)}
        {!filteredItems.length && <div className="food-empty food-empty-card"><span>⌕</span><strong>No menu items found</strong></div>}
      </section>
      <section className="food-reviews"><div className="food-section-heading"><div><small>DEMO REVIEWS</small><h2>Customers say</h2></div></div><blockquote><strong>“Fresh, generous and ready earlier than expected.”</strong><span>Akosua D. · Fictional demo review · ★★★★★</span></blockquote></section>
      {selectedItem && <MealCustomizer item={selectedItem} close={() => setSelectedItem(null)} added={(name) => { setSelectedItem(null); setNotice(`${name} was added to your demo cart.`); }} />}
    </>
  );
}

function MealCustomizer({ item, close, added }: { item: MenuItem; close: () => void; added: (name: string) => void }) {
  const demo = useFoodDemo();
  const [quantity, setQuantity] = useState(1);
  const [options, setOptions] = useState<string[]>([]);
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState("");
  const optionTotal = options.reduce((sum, id) => sum + (item.options.find((option) => option.id === id)?.pricePesewas ?? 0), 0);
  const restaurant = getRestaurant(item.restaurantId)!;
  function add(replace = false) {
    try {
      mutateFoodDemo((state) => addCartItem(state, {
        menuItemId: item.id,
        quantity,
        optionIds: options,
        specialInstructions: instructions,
      }, replace));
      added(item.name);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Could not add this meal.";
      setError(message);
    }
  }
  return (
    <div className="food-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section className="food-modal" role="dialog" aria-modal="true" aria-labelledby="customize-title">
        <button className="food-modal-close" aria-label="Close meal customization" onClick={close}><Icon name="close" /></button>
        <FoodPhoto src={item.image} label={item.name} />
        <div className="food-modal-copy"><small>{restaurant.name}</small><h2 id="customize-title">{item.name}</h2><p>{item.description}</p><div className="food-customize-group"><h3>Optional extras</h3><p>Choose as many as you like.</p>{item.options.map((option) => <label key={option.id}><span><input type="checkbox" checked={options.includes(option.id)} onChange={(event) => setOptions(event.target.checked ? [...options, option.id] : options.filter((id) => id !== option.id))} />{option.name}</span><b>+{formatGhs(option.pricePesewas)}</b></label>)}</div><label className="food-instruction-field"><span>Special instructions</span><textarea value={instructions} maxLength={180} onChange={(event) => setInstructions(event.target.value)} placeholder="For example: less pepper" /></label>{error && <p className="food-inline-error" role="alert">{error}</p>}{error.includes("another restaurant") && <button className="food-replace-cart" onClick={() => add(true)}>Replace {demo.cart.restaurantName} cart</button>}<div className="food-modal-actions"><div className="food-quantity large"><button aria-label="Decrease quantity" onClick={() => setQuantity(Math.max(1, quantity - 1))}><Icon name="minus" /></button><span>{quantity}</span><button aria-label="Increase quantity" onClick={() => setQuantity(Math.min(20, quantity + 1))}><Icon name="plus" /></button></div><button className="food-primary-button" onClick={() => add()}>Add · {formatGhs((item.pricePesewas + optionTotal) * quantity)}<Icon name="bag" /></button></div></div>
      </section>
    </div>
  );
}

function CheckoutView() {
  const router = useRouter();
  const demo = useFoodDemo();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("Ama Demo");
  const [phone, setPhone] = useState("+233 24 000 0102");
  const [address, setAddress] = useState("14 Independence Avenue, Osu");
  const [landmark, setLandmark] = useState("Near the blue pharmacy");
  const [instructions, setInstructions] = useState("");
  const [payment, setPayment] = useState("Mobile Money");
  const [promoCode, setPromoCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const idempotencyKey = useRef("");
  if (!demo.cart.items.length) return <div className="food-empty food-empty-card checkout-empty"><span>🛒</span><strong>Your cart is empty</strong><p>Choose a meal before starting checkout.</p><Link className="food-primary-button" href="/food/restaurants">Browse restaurants</Link></div>;
  async function submit() {
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
    setBusy(true);
    setError("");
    try {
      let orderId = "";
      mutateFoodDemo((state) => {
        const result = placeDemoOrder(state, {
          idempotencyKey: idempotencyKey.current,
          customerName: name,
          customerPhone: phone,
          deliveryAddress: address,
          landmark,
          deliveryInstructions: instructions,
          promoCode,
        });
        orderId = result.order.id;
        return result.state;
      });
      router.push(`/food/orders/${orderId}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the demo order.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="food-page-title"><div><small>SECURE DEMO CHECKOUT</small><h1>Complete your order</h1><p>No money will be collected. All customer details below are fictional.</p></div></div>
      <div className="food-checkout-steps">{["Delivery", "Review", "Payment", "Confirmation"].map((label, index) => <button className={step === index + 1 ? "active" : step > index + 1 ? "complete" : ""} onClick={() => step > index + 1 && setStep(index + 1)} key={label}><span>{step > index + 1 ? "✓" : index + 1}</span>{label}</button>)}</div>
      <div className="food-checkout-grid">
        <section className="food-checkout-card">
          {step === 1 && <><small>STEP 1 OF 4</small><h2>Where should we deliver?</h2><div className="food-form-grid"><label><span>Recipient name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label><label><span>Ghana phone number</span><input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" /></label><label className="full"><span>Delivery address</span><input value={address} onChange={(event) => setAddress(event.target.value)} /></label><label className="full"><span>Landmark</span><input value={landmark} onChange={(event) => setLandmark(event.target.value)} placeholder="e.g. opposite the Goil station" /></label><label className="full"><span>Delivery instructions</span><textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Gate, floor or handover instructions" /></label></div><div className="food-map-selector"><span>Illustrative map</span><b>📍 Osu, Accra</b><small>GPS selection will use ROVA mapping infrastructure in a future authorized phase.</small></div><button className="food-primary-button" onClick={() => setStep(2)}>Review order<Icon name="arrow" /></button></>}
          {step === 2 && <><small>STEP 2 OF 4</small><h2>Review every detail</h2><div className="food-checkout-items">{demo.cart.items.map((item) => <div key={item.id}><FoodPhoto src={item.image} label={item.name} /><span><strong>{item.quantity} × {item.name}</strong><small>{item.optionNames.join(", ") || "Standard"}{item.specialInstructions && ` · ${item.specialInstructions}`}</small></span><b>{formatGhs(cartLineTotal(item))}</b></div>)}</div><div className="food-checkout-address"><Icon name="pin" /><span><strong>{address}</strong><small>{landmark} · {phone}</small></span></div><div className="food-checkout-actions"><button onClick={() => setStep(1)}>Back</button><button className="food-primary-button" onClick={() => setStep(3)}>Choose payment<Icon name="arrow" /></button></div></>}
          {step === 3 && <><small>STEP 3 OF 4</small><h2>Choose a demo payment method</h2><p className="food-warning"><strong>Simulation only.</strong> This interface never contacts a payment provider. A frontend confirmation is not payment proof.</p><div className="food-payment-options">{["Mobile Money", "Debit / credit card", "ROVA Wallet — unavailable", "Cash on delivery — subject to approval"].map((method) => <label className={payment === method ? "selected" : ""} key={method}><input type="radio" name="payment" value={method} checked={payment === method} onChange={() => setPayment(method)} disabled={method.includes("unavailable") || method.includes("approval")} /><span>{method === "Mobile Money" ? "📱" : method.includes("card") ? "💳" : method.includes("Wallet") ? "👛" : "💵"}</span><div><strong>{method}</strong><small>{method.includes("unavailable") || method.includes("approval") ? "Not active in Phase 1" : "Demo selection only"}</small></div></label>)}</div><div className="food-checkout-actions"><button onClick={() => setStep(2)}>Back</button><button className="food-primary-button" disabled={busy} onClick={() => void submit()}>{busy ? "Creating demo order…" : "Place simulated order"}<Icon name="bag" /></button></div>{error && <p className="food-inline-error" role="alert">{error}</p>}</>}
        </section>
        <aside className="food-checkout-summary"><small>ORDER SUMMARY</small><h2>{demo.cart.restaurantName}</h2>{demo.cart.items.map((item) => <p key={item.id}><span>{item.quantity} × {item.name}</span><b>{formatGhs(cartLineTotal(item))}</b></p>)}<label className="food-promo-field"><input value={promoCode} onChange={(event) => setPromoCode(event.target.value)} placeholder="Try ROVA10" /><button type="button" onClick={() => setPromoCode(promoCode.trim())}>Apply</button></label><CartSummary detailed promoCode={promoCode} /><div className="food-demo-note">Fictional order totals are browser-only calculations. Production totals must come from an authoritative server and ledger.</div></aside>
      </div>
    </>
  );
}

function OrdersView({ orderId }: { orderId?: string }) {
  const demo = useFoodDemo();
  const [error, setError] = useState("");
  if (orderId) {
    const order = demo.orders.find((item) => item.id === orderId);
    if (!order) return <NotFoundMessage label="Demo order" />;
    const stages = [
      { title: "Order confirmed", active: true },
      { title: "Restaurant accepted", active: ["ACCEPTED", "PREPARING", "READY_FOR_PICKUP"].includes(order.fulfillmentStatus) },
      { title: "Food being prepared", active: ["PREPARING", "READY_FOR_PICKUP"].includes(order.fulfillmentStatus) },
      { title: "Ready for pickup", active: order.fulfillmentStatus === "READY_FOR_PICKUP" },
      { title: "Driver assigned", active: order.deliveryStatus !== "UNASSIGNED" },
      { title: "En route to you", active: ["EN_ROUTE", "DELIVERED"].includes(order.deliveryStatus) },
      { title: "Delivered", active: order.deliveryStatus === "DELIVERED" },
    ];
    return (
      <>
        <div className="food-tracking-top"><div><Link href="/food/orders">← All orders</Link><small>ORDER {order.reference}</small><h1>{order.deliveryStatus === "DELIVERED" ? "Enjoy your meal!" : "Your order is on its way"}</h1><p>Fictional tracking state · No real driver, GPS or transaction</p></div><span className="food-simulated-pill">SIMULATED DELIVERY</span></div>
        <div className="food-tracking-grid">
          <div className="food-tracking-main">
            <div className="food-tracking-map"><div className="food-map-road road-one" /><div className="food-map-road road-two" /><div className="food-map-restaurant">🏪<span>{order.restaurantName}</span></div><div className="food-map-customer">📍<span>Your demo address</span></div><div className="food-map-driver" style={{ left: `${20 + stages.filter((stage) => stage.active).length * 8}%` }}>🛵</div><small>Illustrative map — not live GPS</small></div>
            <section className="food-tracking-timeline">{stages.map((stage, index) => <div className={stage.active ? "active" : ""} key={stage.title}><span>{stage.active ? "✓" : index + 1}</span><strong>{stage.title}</strong>{stage.active && <small>{order.events.find((event) => event.status === stage.title)?.at ? new Date(order.events.find((event) => event.status === stage.title)!.at).toLocaleTimeString("en-GH", { timeZone: "Africa/Accra", hour: "2-digit", minute: "2-digit" }) : "In progress"}</small>}</div>)}</section>
            {error && <p className="food-inline-error" role="alert">{error}</p>}
            {order.deliveryStatus !== "DELIVERED" && <button className="food-primary-button" disabled={order.fulfillmentStatus !== "READY_FOR_PICKUP"} onClick={() => { try { setError(""); mutateFoodDemo((state) => advanceDemoDelivery(state, order.id)); } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not advance delivery."); } }}>{order.fulfillmentStatus === "READY_FOR_PICKUP" ? "Simulate next delivery step" : "Waiting for restaurant"}<Icon name="bike" /></button>}
          </div>
          <aside className="food-tracking-order"><small>{order.restaurantName}</small><h2>Order summary</h2>{order.items.map((item) => <div className="food-tracking-item" key={item.id}><FoodPhoto src={item.image} label={item.name} /><span><strong>{item.quantity} × {item.name}</strong><small>{item.optionNames.join(", ") || "Standard"}</small></span><b>{formatGhs(cartLineTotal(item))}</b></div>)}<div className="food-tracking-total"><span>Total</span><strong>{formatGhs(order.totalPesewas)}</strong></div><div className="food-driver-demo"><span>KA</span><div><small>SIMULATED DRIVER</small><strong>Kwame Demo</strong><p>Motorcycle · ABC 0000</p></div></div><button>Contact options unavailable</button><p className="food-demo-note">Driver details and location will require approved dispatch and privacy controls.</p></aside>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="food-page-title"><div><small>YOUR ORDERS</small><h1>Order history</h1><p>All orders here are browser-local demonstrations.</p></div></div>
      <div className="food-order-history">{demo.orders.map((order) => <Link href={`/food/orders/${order.id}`} key={order.id}><FoodPhoto src={order.items[0]?.image ?? foodRestaurants[0].image} label={order.items[0]?.name ?? "Food order"} /><div><small>{order.reference} · {new Date(order.createdAt).toLocaleDateString("en-GH")}</small><h3>{order.restaurantName}</h3><p>{order.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}</p></div><span><strong>{formatGhs(order.totalPesewas)}</strong><small>{order.deliveryStatus === "DELIVERED" ? "Delivered" : order.fulfillmentStatus.replaceAll("_", " ").toLowerCase()}</small><Icon name="chevron" /></span></Link>)}</div>
    </>
  );
}

function NotFoundMessage({ label }: { label: string }) {
  return <div className="food-empty food-empty-card"><span>?</span><strong>{label} not found</strong><p>Return to the fictional food marketplace.</p><Link href="/food" className="food-primary-button">Back to ROVA Food</Link></div>;
}

export function FoodCustomerExperience({
  view,
  restaurantId,
  orderId,
}: {
  view: CustomerView;
  restaurantId?: string;
  orderId?: string;
}) {
  const fullWidth = view === "checkout" || view === "tracking" || view === "orders";
  return (
    <main className={`food-app ${fullWidth ? "food-app-wide" : ""}`}>
      <CustomerSidebar view={view} />
      <div className="food-customer-shell">
        <CustomerHeader />
        <div className="food-customer-layout">
          <div className="food-content">
            <DemoBanner />
            {view === "home" && <HomeView />}
            {view === "restaurants" && <RestaurantDiscoveryView />}
            {view === "storefront" && <StorefrontView restaurantId={restaurantId ?? ""} />}
            {view === "checkout" && <CheckoutView />}
            {(view === "orders" || view === "tracking") && <OrdersView orderId={view === "tracking" ? orderId : undefined} />}
          </div>
          {!fullWidth && <CartPanel />}
        </div>
        <nav className="food-mobile-nav" aria-label="Food mobile navigation"><Link href="/food"><Icon name="home" /><span>Home</span></Link><Link href="/food/restaurants"><Icon name="search" /><span>Search</span></Link><Link href="/food/orders"><Icon name="bag" /><span>Orders</span></Link><Link href="/food#favorites"><Icon name="heart" /><span>Favorites</span></Link><Link href="/customer"><Icon name="user" /><span>Account</span></Link></nav>
      </div>
    </main>
  );
}
