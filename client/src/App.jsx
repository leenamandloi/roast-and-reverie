import { useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function api(url, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(`${API_BASE}/api${url}`, {
    method,
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Cannot reach the café server. Try again.');
  return data;
}

function useReveal(dep) {
  useEffect(() => {
    const els = document.querySelectorAll('.reveal:not(.is-visible)');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('is-visible');
          io.unobserve(e.target);
        }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -32px 0px' });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [dep]);
}

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem('rr-cart') || '{}');
    if (!saved || typeof saved !== 'object') return {};
    return Object.fromEntries(Object.entries(saved).filter(([, v]) => v && typeof v.id === 'string' && v.qty > 0));
  } catch {
    return {};
  }
}

const safeNext = value => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/account');

function Form({ url, button, done, extra, onDone, children }) {
  const [msg, setMsg] = useState(''), [isErr, setIsErr] = useState(false), [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMsg('');
    setIsErr(false);
    try {
      await api(url, { ...Object.fromEntries(new FormData(form)), ...extra });
      form.reset(); setMsg(done); onDone?.();
    } catch (err) { setIsErr(true); setMsg(err.message); }
    setBusy(false);
  }
  return <form onSubmit={submit}>{children}<button className="btn" disabled={busy}>{busy ? 'Sending…' : button}</button><p role={isErr ? 'alert' : 'status'} className={msg ? (isErr ? 'form-err' : 'form-msg') : ''}>{msg}</p></form>;
}
const Field = ({ label, as: Tag = 'input', ...p }) => <label>{label}<Tag required {...p} /></label>;

const img = n => `/images/${n}`;
const cups = ['Reverie Espresso', 'Flat White', 'South Indian Filter', 'Cold Brew', 'Masala Chai', 'Hot Chocolate'];
const beans = ['House Blend Beans', 'Dark Roast Beans', 'Single Origin Beans'];
const dishes = ['Peach Iced Tea', 'Butter Croissant', 'Paneer Pesto Toastie', 'Mushroom on Toast', 'Basque Cheesecake', 'Tiramisu'];
const photo = n => dishes.includes(n) ? img(n.toLowerCase().replaceAll(' ', '-') + '.jpeg') : cups.includes(n) ? img(`menu-${cups.indexOf(n) + 1}.png`) : beans.includes(n) ? img(`product-${beans.indexOf(n) + 1}.png`) : null;
const faqs = [['Do I need a reservation?', 'Walk-ins are welcome. Book ahead for weekends.'], ['Do you host private events?', 'Yes. Choose "Private event" on the booking form.'], ['Is there Wi-Fi?', 'Yes, free for guests.']];
const reviews = ['The flat white is worth the trip.', 'A calm corner to read and work.', 'Cheesecake and cold brew, every weekend.'];
const posts = [['How we brew filter coffee', 'Chicory, a slow drip and hot frothy milk.', 'Freshly brewed South Indian filter coffee'], ['Choosing your beans', 'Light roasts taste brighter. Dark roasts taste fuller.', 'Roasted coffee beans close up'], ['Latte art, one pour at a time', 'It starts with well-steamed milk.', 'Barista pouring latte art']];
const Title = ({ a, b }) => <h2 className="heading reveal">{a} <span>{b}</span></h2>;

function SkeletonGrid({ count = 3 }) {
  return <div className="grid" aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <div className="box skeleton-card" key={i}><div className="sk sk-img" /><div className="sk sk-line" /><div className="sk sk-line short" /><div className="sk sk-btn" /></div>)}
  </div>;
}

function Home({ add, user }) {
  const [items, setItems] = useState(null), [err, setErr] = useState(''), { hash } = useLocation();
  useEffect(() => {
    api('/menu').then(setItems).catch(e => { setErr(e.message); setItems([]); });
  }, []);
  useEffect(() => { document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }); }, [hash, items]);
  useReveal(items?.length ?? -1);

  const cards = names => {
    if (items === null) return <SkeletonGrid count={names.length} />;
    const filtered = items.filter(i => names.includes(i.name));
    if (!filtered.length) return <p className="center muted">{err || 'Menu items will appear here shortly.'}</p>;
    return <div className="grid">{filtered.map((i, idx) =>
      <article className="box card reveal" style={{ '--d': `${idx * 90}ms` }} key={i.id}>
        <div className="card-media"><img className={dishes.includes(i.name) ? 'dish' : ''} src={photo(i.name)} alt={i.name} /></div>
        <h3>{i.name}</h3><p>{i.description}</p><b>₹{i.price}</b>
        <button className="btn" onClick={() => add(i)}>Add to cart</button>
      </article>)}</div>;
  };

  return <>
    <header className="hero" style={{ '--hero-bg': `url(${img('home-img.jpeg')})` }}>
      <div className="hero-content">
        <span className="hero-kicker">Small-batch roastery &amp; café</span>
        <h1>Fresh coffee, slow mornings</h1>
        <p>Freshly roasted coffee, warm food and tables made for long conversations.</p>
        <div className="hero-actions">
          <Link className="btn" to="/reserve">Reserve a table</Link>
          <Link className="btn btn-ghost" to="/menu">Explore menu</Link>
        </div>
      </div>
      <a className="scroll-cue" href="#about" aria-label="Scroll to About section"><i className="fas fa-chevron-down" /></a>
    </header>
    <section id="about"><Title a="About" b="us" />
      <div className="split about reveal">
        <div className="about-media"><img src={img('about-img.jpeg')} alt="Coffee being poured into a black cup" /></div>
        <div><h3>Why linger here?</h3><p>Roast &amp; Reverie is a neighbourhood café for people who like to stay a while. We roast in small batches and grind only when you order.</p><Link className="btn" to="/menu">See the menu</Link></div>
      </div>
    </section>
    <section id="menu"><Title a="Our" b="menu" />{cards(['Reverie Espresso', 'Butter Croissant', 'Paneer Pesto Toastie'])}<p className="center reveal"><Link className="btn" to="/menu">Full menu</Link></p></section>
    <section id="beans"><Title a="Our" b="beans" />{cards(beans)}</section>
    <section id="review"><Title a="Guest" b="reviews" />
      <div className="grid">{reviews.map((t, i) =>
        <figure className="box card reveal" style={{ '--d': `${i * 90}ms` }} key={t}>
          <img className="quote-mark" src={img('quote-img.png')} alt="" />
          <p>{t}</p>
          <img className="face" src={img(`pic-${i + 1}.png`)} alt="Guest portrait" />
          <figcaption>Sample review</figcaption>
        </figure>)}
      </div>
    </section>
    <section id="contact"><Title a="Contact" b="us" /><div className="reveal"><Contact user={user} /></div></section>
    <section id="blogs"><Title a="Our" b="blogs" />
      <div className="grid">{posts.map(([t, d, alt], i) =>
        <article className="box post card reveal" style={{ '--d': `${i * 90}ms` }} key={t}>
          <div className="post-media"><img src={img(`blog-${i + 1}.jpeg`)} alt={alt} /></div>
          <h3>{t}</h3><p>{d}</p>
        </article>)}
      </div>
    </section>
    <section className="narrow"><Title a="Common" b="questions" />
      {faqs.map(([q, a], i) => <details className="reveal" style={{ '--d': `${i * 70}ms` }} key={q}><summary>{q}</summary><p>{a}</p></details>)}
    </section>
  </>;
}

function Menu({ cart, setCart, notify, user }) {
  const [items, setItems] = useState(null), [cat, setCat] = useState('All'), [err, setErr] = useState(''), [params] = useSearchParams(), q = (params.get('q') || '').toLowerCase(), [placed, setPlaced] = useState(false);
  useEffect(() => { api('/menu').then(setItems).catch(e => setErr(e.message)); }, []);
  const change = (i, d) => {
    setPlaced(false);
    setCart(c => {
      const qty = Math.min(20, (c[i.id]?.qty || 0) + d), next = { ...c, [i.id]: { ...i, qty } };
      if (qty < 1) delete next[i.id];
      return next;
    });
    if (d > 0) notify?.(`Added ${i.name} to your order`);
  };
  const lines = Object.values(cart), { hash } = useLocation();
  useEffect(() => { if (hash === '#order' && items) document.getElementById('order')?.scrollIntoView({ behavior: 'smooth' }); }, [hash, items]);
  const visible = items?.filter(i => (cat === 'All' || i.category === cat) && i.name.toLowerCase().includes(q)) || [];

  return <section><h1>Menu</h1>
    {err && <p role="alert" className="form-err">{err}</p>}
    {!items && !err && <div aria-label="Loading the menu">{Array.from({ length: 5 }, (_, i) => <div className="row skeleton-row" key={i}><div className="sk sk-circle" /><div><div className="sk sk-line" /><div className="sk sk-line short" /></div><div className="sk sk-btn" /></div>)}</div>}
    {items && <div className="tabs">{['All', ...new Set(items.map(i => i.category))].map(c => <button key={c} aria-pressed={c === cat} onClick={() => setCat(c)}>{c}</button>)}</div>}
    <div>
      {items && !visible.length && <p className="muted empty-state">No menu items match{q ? ` “${params.get('q')}”` : ''}. Try another filter or clear search.</p>}
      <ul key={`${cat}-${q}`}>{visible.map((i, idx) =>
        <li key={i.id} className="row menu-row" style={{ '--d': `${Math.min(idx * 45, 360)}ms` }}>
          {photo(i.name) && <img className="thumb" src={photo(i.name)} alt={i.name} />}
          <div><h3>{i.name}</h3><p>{i.description}</p></div>
          <b>₹{i.price}</b>
          <button className="btn" onClick={() => change(i, 1)}>Add</button>
        </li>)}</ul>
      <aside className="order" id="order">
        <div className="brand"><img src={img('logo.png')} alt="Roast & Reverie logo" /><h3>Roast &amp; Reverie</h3><p>Order ahead, pick up at the counter.</p>
          {!user && <p className="muted small"><Link className="text-link" to="/login?next=/menu%23order">Sign in</Link> to save orders to your account.</p>}</div>
        <div><h2><i className="fas fa-mug-hot" /> Your order</h2>
          {!lines.length && <p>{placed ? 'Order placed. Pay at the counter when you collect it.' : 'Add something from the menu to start a pickup order.'}</p>}
          {lines.map(l => <div className="row cart-line" key={l.id}><span>{l.name}</span><button className="qty-btn" aria-label={`Remove one ${l.name}`} onClick={() => change(l, -1)}>−</button><strong>{l.qty}</strong><button className="qty-btn" aria-label={`Add one ${l.name}`} onClick={() => change(l, 1)}>+</button></div>)}
          {!!lines.length && <><h3>Total ₹{lines.reduce((s, l) => s + l.price * l.qty, 0)}</h3>
            <Form key={user?.id || 'guest'} url="/orders" button="Place order" done="" extra={{ items: lines.map(l => ({ id: l.id, qty: l.qty })) }} onDone={() => { setCart({}); setPlaced(true); notify?.('Order placed for pickup'); }}>
              <Field label="Name" name="name" defaultValue={user?.name || ''} />
              <Field label="Phone" name="phone" type="tel" pattern="[0-9+ \-]{8,15}" defaultValue={user?.phone || ''} />
            </Form></>}
        </div>
      </aside>
    </div>
  </section>;
}

const Reserve = ({ user }) => <section className="narrow"><h1>Reserve a table</h1>
  {!user && <p className="muted">Have an account? <Link className="text-link" to="/login?next=/reserve">Sign in</Link> to track your booking.</p>}
  <Form key={user?.id || 'guest'} url="/bookings" button="Request table" done="Request sent. We'll call to confirm your table.">
    <Field label="Name" name="name" defaultValue={user?.name || ''} />
    <Field label="Phone" name="phone" type="tel" pattern="[0-9+ \-]{8,15}" defaultValue={user?.phone || ''} />
    <Field label="Date" name="date" type="date" min={new Date().toLocaleDateString('en-CA')} />
    <Field label="Time" name="time" type="time" min="08:00" max="22:00" />
    <Field label="Guests" name="guests" type="number" min="1" max="20" defaultValue="2" />
    <Field label="Occasion" name="type" as="select"><option>Table</option><option>Birthday</option><option>Private event</option></Field>
    <Field label="Special request (optional)" name="note" as="textarea" required={false} /></Form></section>;

const Contact = ({ user }) => <div className="narrow"><p>Open every day, 8 AM to 10 PM. Add your address and phone number here.</p>
  <Form key={user?.id || 'guest'} url="/messages" button="Send message" done="Message sent.">
    <Field label="Name" name="name" defaultValue={user?.name || ''} />
    <Field label="Email" name="email" type="email" defaultValue={user?.email || ''} />
    <Field label="Message" name="message" as="textarea" maxLength="1000" /></Form></div>;

function Auth({ user, setUser, notify }) {
  const [params] = useSearchParams(), [mode, setMode] = useState(params.get('mode') === 'signup' ? 'signup' : 'login');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = useNavigate(), next = safeNext(params.get('next'));

  useEffect(() => {
    if (user) go(next, { replace: true });
  }, [user, next, go]);

  async function submit(e) {
    e.preventDefault();
    setErr(''); setBusy(true);
    const body = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const data = await api(mode === 'signup' ? '/auth/signup' : '/auth/login', body);
      setUser(data.user);
      notify?.(mode === 'signup' ? `Welcome, ${data.user.name}!` : `Welcome back, ${data.user.name}`);
      go(data.user.role === 'admin' && !params.get('next') ? '/admin' : next, { replace: true });
    } catch (x) {
      setErr(x.message);
    }
    setBusy(false);
  }

  return <section className="narrow auth-wrap">
    <div className="auth-card">
      <div className="auth-head">
        <img src={img('logo.png')} alt="" />
        <h1>{mode === 'login' ? 'Welcome back' : 'Join the table'}</h1>
        <p className="muted">{mode === 'login' ? 'Sign in to view orders, reservations, or manage the café.' : 'Create an account to save your orders and table bookings.'}</p>
      </div>
      <div className="tabs auth-tabs" role="tablist">
        <button type="button" role="tab" aria-pressed={mode === 'login'} aria-selected={mode === 'login'} onClick={() => { setMode('login'); setErr(''); }}>Sign in</button>
        <button type="button" role="tab" aria-pressed={mode === 'signup'} aria-selected={mode === 'signup'} onClick={() => { setMode('signup'); setErr(''); }}>Create account</button>
      </div>
      <form key={mode} className="auth-form" onSubmit={submit}>
        {mode === 'signup' && <>
          <Field label="Full name" name="name" autoComplete="name" minLength={2} />
          <Field label="Phone (optional)" name="phone" type="tel" pattern="[0-9+ \-]{8,15}" autoComplete="tel" required={false} />
        </>}
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field label="Password" name="password" type="password" minLength={mode === 'signup' ? 8 : 1} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
        <button className="btn auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        {err && <p role="alert" className="form-err">{err}</p>}
      </form>
    </div>
  </section>;
}

function Account({ user, authReady, logout }) {
  const [history, setHistory] = useState(null), [err, setErr] = useState('');
  const go = useNavigate();

  useEffect(() => {
    if (authReady && !user) go('/login?next=/account', { replace: true });
  }, [authReady, user, go]);

  useEffect(() => {
    if (!user) return;
    api('/account/history').then(setHistory).catch(e => setErr(e.message));
  }, [user]);

  if (!authReady || !user) return <section className="narrow"><p className="muted">Loading account…</p></section>;

  return <section className="narrow">
    <div className="profile-card">
      <div>
        <span className="role-pill">{user.role === 'admin' ? 'Admin' : 'Member'}</span>
        <h1>{user.name}</h1>
        <p className="muted">{user.email}{user.phone ? ` · ${user.phone}` : ''}</p>
      </div>
      <div className="admin-bar">
        {user.role === 'admin' && <Link className="btn" to="/admin">Staff desk</Link>}
        <button className="btn btn-ghost" onClick={logout}>Sign out</button>
      </div>
    </div>
    {err && <p role="alert" className="form-err">{err}</p>}
    <div className="admin-group">
      <h2>Your orders ({history?.orders?.length ?? '…'})</h2>
      {history && !history.orders.length && <p className="muted">No orders yet. <Link className="text-link" to="/menu">Browse the menu</Link>.</p>}
      <ul className="admin-list">{history?.orders?.map(o =>
        <li key={o.id}>
          <div className="history-top"><strong>₹{o.total}</strong><span className="muted small">{o.createdAt}</span></div>
          <div>{o.items.map(i => `${i.qty} × ${i.name}`).join(', ')}</div>
        </li>)}</ul>
    </div>
    <div className="admin-group">
      <h2>Your reservations ({history?.bookings?.length ?? '…'})</h2>
      {history && !history.bookings.length && <p className="muted">No table bookings yet. <Link className="text-link" to="/reserve">Reserve a table</Link>.</p>}
      <ul className="admin-list">{history?.bookings?.map(b =>
        <li key={b.id}>
          <div className="history-top"><strong>{b.date} at {b.time}</strong><span className="role-pill">{b.type}</span></div>
          <div>{b.guests} guest{b.guests > 1 ? 's' : ''} · {b.phone}{b.note ? ` · ${b.note}` : ''}</div>
        </li>)}</ul>
    </div>
  </section>;
}

function Admin({ user, authReady, logout }) {
  const [data, setData] = useState(null), [err, setErr] = useState(''), [tab, setTab] = useState('bookings');

  async function fetchAdmin() {
    setErr('');
    try { setData(await api('/admin')); }
    catch (x) { setErr(x.message); }
  }

  useEffect(() => {
    if (authReady && user?.role === 'admin') fetchAdmin();
  }, [authReady, user]);

  if (!authReady) return <section className="narrow"><p className="muted">Checking access…</p></section>;
  if (!user) return <section className="narrow auth-wrap"><div className="auth-card">
    <h1>Staff desk</h1>
    <p className="muted">Sign in with your admin account to view bookings, orders, messages, and registered guests.</p>
    <Link className="btn" to="/login?next=/admin">Sign in as admin</Link>
  </div></section>;
  if (user.role !== 'admin') return <section className="narrow auth-wrap"><div className="auth-card">
    <h1>Admin access required</h1>
    <p className="muted">You are signed in as {user.email} ({user.role}). Sign in with an admin account to access the staff desk.</p>
    <div className="admin-bar"><Link className="btn" to="/account">My account</Link><button className="btn btn-ghost" onClick={logout}>Sign out</button></div>
  </div></section>;

  const show = {
    bookings: b => <><div className="history-top"><strong>{b.date} {b.time} — {b.name}</strong><span className="role-pill">{b.type}</span></div><div>{b.guests} guests · {b.phone}{b.note ? ` · ${b.note}` : ''}</div></>,
    orders: o => <><div className="history-top"><strong>{o.name} — ₹{o.total}</strong><span className="muted small">{o.phone}</span></div><div>{o.items.map(i => `${i.qty} × ${i.name}`).join(', ')}</div></>,
    messages: m => <><div className="history-top"><strong>{m.name}</strong><span className="muted small">{m.email}</span></div><div>{m.message}</div></>,
    users: u => <><div className="history-top"><strong>{u.name}</strong><span className="role-pill">{u.role}</span></div><div>{u.email}{u.phone ? ` · ${u.phone}` : ''}</div></>
  };

  return <section className="narrow">
    <div className="profile-card">
      <div><span className="role-pill">Admin</span><h1>Staff desk</h1><p className="muted">{user.email}</p></div>
      <div className="admin-bar">
        <button className="btn" onClick={fetchAdmin}>Refresh</button>
        <button className="btn btn-ghost" onClick={logout}>Sign out</button>
      </div>
    </div>
    {err && <p role="alert" className="form-err">{err}</p>}
    {!data && !err && <p className="muted">Loading dashboard…</p>}
    {data && <>
      <div className="tabs">{Object.keys(show).map(k =>
        <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{k[0].toUpperCase() + k.slice(1)} ({data[k].length})</button>)}
      </div>
      <div className="admin-group" key={tab}>
        {!data[tab].length && <p className="muted">Nothing yet.</p>}
        <ul className="admin-list">{data[tab].map((d, idx) =>
          <li className="menu-row" style={{ '--d': `${Math.min(idx * 35, 280)}ms` }} key={d.id}>{show[tab](d)}</li>)}</ul>
      </div>
    </>}
  </section>;
}

export default function App() {
  const [cart, setCart] = useState(loadCart), [panel, setPanel] = useState(''), [scrolled, setScrolled] = useState(false);
  const [toast, setToast] = useState(''), [badgeTick, setBadgeTick] = useState(0);
  const [user, setUser] = useState(null), [authReady, setAuthReady] = useState(false);
  const { pathname, search, hash } = useLocation(), go = useNavigate();

  useEffect(() => {
    api('/auth/me').then(d => setUser(d.user)).catch(() => {}).finally(() => setAuthReady(true));
  }, []);
  useEffect(() => {
    try { localStorage.setItem('rr-cart', JSON.stringify(cart)); } catch {}
  }, [cart]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => { setPanel(''); if (!hash) window.scrollTo(0, 0); }, [pathname, search, hash]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const lines = Object.values(cart), count = lines.reduce((s, l) => s + l.qty, 0);
  const notify = msg => { setToast(msg); setBadgeTick(n => n + 1); };
  const add = i => {
    setCart(c => ({ ...c, [i.id]: { ...i, qty: Math.min(20, (c[i.id]?.qty || 0) + 1) } }));
    notify(`Added ${i.name} to your cart`);
  };
  const remove = id => setCart(({ [id]: _, ...rest }) => rest);
  const logout = async () => {
    try { await api('/auth/logout', {}); } catch {}
    setUser(null);
    setToast('Signed out');
    go('/');
  };
  const icon = (name, fa, label) => <button className="icon" aria-label={label} aria-expanded={panel === name} onClick={() => setPanel(panel === name ? '' : name)}><i className={'fas ' + fa} /></button>;

  return <>
    <nav className={scrolled ? 'scrolled' : ''}>
      <Link to="/" className="logo"><img src={img('logo.png')} alt="" />Roast &amp; Reverie</Link>
      <div className={'links' + (panel === 'menu' ? ' open' : '')}>
        {['about', 'menu', 'beans', 'review', 'contact', 'blogs'].map(h => <Link key={h} to={'/#' + h} onClick={() => setPanel('')}>{h}</Link>)}
        <Link to="/reserve">reserve</Link>
        <Link to={user ? '/account' : '/login'} className="nav-mobile-auth">{user ? user.name.split(' ')[0] : 'Sign in'}</Link>
      </div>
      <div className="nav-actions">
        {icon('search', 'fa-search', 'Search the menu')}
        {icon('cart', 'fa-shopping-cart', `Cart, ${count} items`)}{count > 0 && <sup key={badgeTick} className="badge-pop">{count}</sup>}
        <Link className="nav-auth" to={user ? '/account' : '/login'} aria-label={user ? 'My account' : 'Sign in'}>
          <i className={`fas ${user ? 'fa-user-check' : 'fa-user'}`} />
          <span>{user ? user.name.split(' ')[0] : 'Sign in'}</span>
        </Link>
        {icon('menu', 'fa-bars', 'Open navigation')}
      </div>
      {panel === 'search' && <form className="search panel-drop" onSubmit={e => { e.preventDefault(); go('/menu?q=' + encodeURIComponent(new FormData(e.currentTarget).get('q'))); setPanel(''); }}><input name="q" type="search" placeholder="Search the menu" autoFocus /></form>}
      {panel === 'cart' && <aside className="drawer panel-drop">{!lines.length && <p>Your cart is empty.</p>}
        {lines.map(l => <div className="row" key={l.id}>{photo(l.name) && <img className="thumb" src={photo(l.name)} alt="" />}<div>{l.name}<br />{l.qty} × ₹{l.price}</div><button className="icon dim" aria-label={`Remove ${l.name}`} onClick={() => remove(l.id)}>×</button></div>)}
        <Link className="btn" to="/menu#order" onClick={() => setPanel('')}>{lines.length ? 'Checkout' : 'See the menu'}</Link></aside>}
    </nav>
    <main>
      <div className="page-enter" key={pathname}>
        <Routes>
          <Route path="/menu" element={<Menu cart={cart} setCart={setCart} notify={notify} user={user} />} />
          <Route path="/reserve" element={<Reserve user={user} />} />
          <Route path="/login" element={<Auth user={user} setUser={setUser} notify={notify} />} />
          <Route path="/account" element={<Account user={user} authReady={authReady} logout={logout} />} />
          <Route path="/admin" element={<Admin user={user} authReady={authReady} logout={logout} />} />
          <Route path="*" element={<Home add={add} user={user} />} />
        </Routes>
      </div>
    </main>
    {toast && <div className="toast" role="status" aria-live="polite"><i className="fas fa-check-circle" /> {toast}</div>}
    <footer><b className="logo">Roast &amp; Reverie</b><p>Open every day, 8 AM to 10 PM</p><Link to={user?.role === 'admin' ? '/admin' : '/login?next=/admin'}>Staff login</Link></footer>
  </>;
}
