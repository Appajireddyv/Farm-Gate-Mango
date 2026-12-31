import { Link, useNavigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import FarmerHome from './FarmerHome';
import { authAPI, productsAPI, resolveMediaUrl } from '../api';
import ProductCard from '../components/ProductCard';
import { Truck, ShieldCheck, Leaf, IndianRupee, Search, MapPin, ChevronLeft, ChevronRight, Pause, Play, BadgeCheck } from 'lucide-react';
import { carouselImages } from '../assets/carouselImages';

const HERO_CAROUSEL_IMAGES = carouselImages;
const MANGO_VARIETIES = [
  { slug: 'alphonso', name: 'Alphonso', note: 'Rich, sweet, and aromatic', icon: '🥭' },
  { slug: 'kesar', name: 'Kesar', note: 'Fragrant with a smooth texture', icon: '🍊' },
  { slug: 'dasheri', name: 'Dasheri', note: 'Juicy and naturally sweet', icon: '🥭' },
  { slug: 'langra', name: 'Langra', note: 'Distinctive flavor, fiber-light', icon: '🥭' },
  { slug: 'totapuri', name: 'Totapuri', note: 'Bright, tangy, and versatile', icon: '🍋' },
  { slug: 'other', name: 'More varieties', note: 'Discover mangoes from local farms', icon: '🌿' },
];

export default function Home() {
  const { user, loading: authLoading } = useAuth();
  const [featured, setFeatured] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [recentlyViewed, setRecentlyViewed] = useState([]);
  const [pincode, setPincode] = useState('');
  const [pincodeMessage, setPincodeMessage] = useState('Delivery coverage is not configured yet. Please confirm availability with the farmer before ordering.');
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [farmerSpotlights, setFarmerSpotlights] = useState([]);
  const navigate = useNavigate();

  useEffect(() => {
    if (!authLoading && user?.role === 'farmer') return;
    productsAPI.list({ sort: 'rating', page_size: 24 }).then(res => {
      setFeatured((res.data.results || []).slice(0, 3));
    }).catch(() => {});
  }, [authLoading, user?.role]);

  useEffect(() => {
    authAPI.getFarmers()
      .then(res => {
        const farmers = Array.isArray(res.data) ? res.data : res.data.results || [];
        setFarmerSpotlights(farmers.slice(0, 3));
      })
      .catch(() => setFarmerSpotlights([]));
  }, []);

  useEffect(() => {
    if (!authLoading && user?.role === 'farmer') return;
    const stored = JSON.parse(localStorage.getItem('recentlyViewed') || '[]');
    if (!stored.length) return;
    Promise.all(stored.slice(0, 4).map(id => productsAPI.detail(id).then(res => res.data).catch(() => null)))
      .then(items => setRecentlyViewed(items.filter(Boolean)));
  }, [authLoading, user?.role]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => setReducedMotion(preference.matches);
    syncPreference();
    if (preference.addEventListener) {
      preference.addEventListener('change', syncPreference);
      return () => preference.removeEventListener('change', syncPreference);
    }
    preference.addListener(syncPreference);
    return () => preference.removeListener(syncPreference);
  }, []);

  useEffect(() => {
    if (carouselPaused || reducedMotion) return undefined;
    const interval = window.setInterval(() => {
      setCarouselIndex(prevIndex => (prevIndex + 1) % HERO_CAROUSEL_IMAGES.length);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [carouselPaused, reducedMotion]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const trimmed = searchText.trim();
    navigate(`/products${trimmed ? `?search=${encodeURIComponent(trimmed)}` : ''}`);
  };

  const handlePincodeSubmit = (event) => {
    event.preventDefault();
    if (/^[1-9][0-9]{5}$/.test(pincode)) {
      setPincodeMessage(`PIN ${pincode} is valid, but delivery coverage is not configured yet. Please confirm availability with the farmer before ordering.`);
    } else {
      setPincodeMessage('Enter a valid 6-digit pincode to check delivery.');
    }
  };

  // Keep the farmer page separate while all Home hooks remain unconditional.
  if (!authLoading && user?.role === 'farmer') return <FarmerHome />;

  return (
    <div>
      {/* Hero */}
      <section
        className="hero"
        aria-label="Farm 2 Door seasonal mango highlights"
        style={{
          backgroundImage: `linear-gradient(90deg, rgba(20, 42, 30, 0.83), rgba(20, 42, 30, 0.38)), url(${HERO_CAROUSEL_IMAGES[carouselIndex]})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <div className="hero-badge">· No Middlemen · Direct from Farm</div>
        <h1 className="hero-title display-font">
          Fresh Mangoes,<br />Straight from the<br />Farmer's Hand
        </h1>
        <p className="hero-subtitle">
          Buy directly from farmers. No brokers, no commissions — explore each farm's listing and current harvest details.
        </p>

        <div className="hero-actions">
          <Link to="/products" className="btn btn-amber" style={{ fontSize: '1rem', padding: '0.8rem 2rem' }}>
            Shop Fresh Mangoes 🥭
          </Link>
          <Link to="/register?role=farmer" className="btn btn-secondary" style={{ fontSize: '1rem', padding: '0.8rem 2rem', borderColor: 'rgba(255,255,255,0.5)', color: 'white' }}>
            Sell Your Mangoes
          </Link>
        </div>

        <form className="hero-search" onSubmit={handleSearchSubmit}>
          <div style={{ position: 'relative', width: '100%' }}>
            <Search size={18} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }} />
            <input
              className="form-control"
              type="search"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder="Search mango varieties or farmers..."
              style={{ paddingLeft: '3rem', minHeight: '54px' }}
            />
          </div>
          <button type="submit" className="btn btn-primary hero-action-full" style={{ minWidth: '170px' }}>
            Search
          </button>
        </form>
        {HERO_CAROUSEL_IMAGES.length > 1 && (
          <div className="hero-carousel-controls" role="group" aria-label="Hero image controls">
            <button type="button" className="hero-carousel-arrow" onClick={() => setCarouselIndex(index => (index - 1 + HERO_CAROUSEL_IMAGES.length) % HERO_CAROUSEL_IMAGES.length)} aria-label="Previous hero image">
              <ChevronLeft size={18} />
            </button>
            <div className="hero-carousel-dots" role="group" aria-label="Choose a hero image">
              {HERO_CAROUSEL_IMAGES.map((image, index) => (
                <button
                  type="button"
                  key={image}
                  className={`hero-carousel-dot${index === carouselIndex ? ' active' : ''}`}
                  onClick={() => setCarouselIndex(index)}
                  aria-label={`Show hero image ${index + 1}`}
                  aria-current={index === carouselIndex ? 'true' : undefined}
                />
              ))}
            </div>
            <button type="button" className="hero-carousel-arrow" onClick={() => setCarouselIndex(index => (index + 1) % HERO_CAROUSEL_IMAGES.length)} aria-label="Next hero image">
              <ChevronRight size={18} />
            </button>
            <button
              type="button"
              className="hero-carousel-pause"
              onClick={() => setCarouselPaused(paused => !paused)}
              disabled={reducedMotion}
              aria-label={reducedMotion ? 'Slideshow paused for reduced motion' : carouselPaused ? 'Resume hero slideshow' : 'Pause hero slideshow'}
            >
              {carouselPaused || reducedMotion ? <Play size={16} /> : <Pause size={16} />}
              <span>{reducedMotion ? 'Paused' : carouselPaused ? 'Play' : 'Pause'}</span>
            </button>
          </div>
        )}
      </section>

      <section className="section variety-section">
        <div className="container">
          <div className="variety-section-heading">
            <div>
              <span className="variety-eyebrow">Find your favorite</span>
              <h2 className="page-title">Explore mango varieties</h2>
              <p className="page-subtitle" style={{ marginBottom: 0 }}>Choose a variety to see what farmers have in season.</p>
            </div>
            <Link to="/products" className="btn btn-secondary btn-sm">All mangoes →</Link>
          </div>
          <div className="variety-grid">
            {MANGO_VARIETIES.map(variety => (
              <Link
                key={variety.slug}
                to={`/products?category=${variety.slug}`}
                className="variety-card"
              >
                <span className="variety-icon" aria-hidden="true">{variety.icon}</span>
                <strong>{variety.name}</strong>
                <span>{variety.note}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="section" style={{ background: '#f8fafc' }}>
        <div className="container">
          <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
            <h2 className="page-title">How it works</h2>
            <p className="page-subtitle" style={{ marginBottom: 0 }}>Browse farmer listings, confirm delivery, and follow your order status.</p>
          </div>
          <div className="grid grid-3" style={{ gap: '1.5rem' }}>
            {[
              {
                title: 'Browse the best mangoes',
                desc: 'Explore premium varieties from local growers and choose the freshest harvest.',
                icon: <Truck size={28} color="#2d6a4f" />,
              },
              {
                title: 'Order directly',
                desc: 'Place your order in a few taps and support farmers with fair prices.',
                icon: <IndianRupee size={28} color="#2d6a4f" />,
              },
              {
                title: 'Follow order updates',
                desc: 'Check the order status shared by your farmer and confirm delivery details before ordering.',
                icon: <Leaf size={28} color="#2d6a4f" />,
              },
            ].map(step => (
              <div key={step.title} className="card" style={{ padding: '2rem', textAlign: 'left', minHeight: '220px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', marginBottom: '1.3rem' }}>
                  <div style={{ width: '3rem', height: '3rem', borderRadius: '16px', background: '#d8f3dc', display: 'grid', placeItems: 'center' }}>{step.icon}</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{step.title}</div>
                </div>
                <p style={{ color: '#4b5563', lineHeight: 1.7 }}>{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Trust signals */}
      <section style={{ background: 'white', padding: '2rem 0', borderBottom: '1px solid #e5e7eb' }}>
        <div className="container">
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.5rem' }}>
            {[
              { icon: <IndianRupee size={28} color="#2d6a4f" />, title: 'Fair Prices', desc: 'No broker commissions' },
              { icon: <Leaf size={28} color="#2d6a4f" />, title: 'Harvest details', desc: 'Shared by each grower' },
              { icon: <Truck size={28} color="#2d6a4f" />, title: 'Order updates', desc: 'Follow each order status' },
              { icon: <ShieldCheck size={28} color="#2d6a4f" />, title: 'Know your grower', desc: 'Explore farmer profiles' },
            ].map(f => (
              <div key={f.title} style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ background: '#d8f3dc', padding: '0.8rem', borderRadius: '12px' }}>{f.icon}</div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>{f.title}</div>
                  <div style={{ fontSize: '0.85rem', color: '#6b7280' }}>{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {farmerSpotlights.length > 0 && (
        <section className="section farmer-spotlight-section">
          <div className="container">
            <div className="variety-section-heading">
              <div>
                <span className="variety-eyebrow">From the people who grow them</span>
                <h2 className="page-title">Meet the farmers</h2>
                <p className="page-subtitle" style={{ marginBottom: 0 }}>Discover the growers behind your next mango order.</p>
              </div>
            </div>
            <div className="farmer-spotlight-grid">
              {farmerSpotlights.map(farmer => {
                const name = [farmer.first_name, farmer.last_name].filter(Boolean).join(' ') || farmer.username;
                const location = [farmer.village, farmer.district, farmer.state].filter(Boolean).join(', ');
                const photo = resolveMediaUrl(farmer.profile_pic);
                return (
                  <Link to={`/farmers/${farmer.id}`} className="farmer-spotlight-card" key={farmer.id}>
                    <span className="farmer-spotlight-icon" aria-hidden="true">
                      {photo ? <img src={photo} alt="" loading="lazy" /> : '🌾'}
                    </span>
                    <strong>{name}{farmer.is_verified && <BadgeCheck size={16} aria-label="Phone verified" />}</strong>
                    {location && <span>{location}</span>}
                    <span className="farmer-spotlight-link">Visit farm store →</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Featured products */}
      <section className="section">
        <div className="container">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '1.5rem' }}>
            <div>
              <h2 className="page-title">Top-rated Mangoes</h2>
              <p className="page-subtitle" style={{ marginBottom: 0 }}>Customer favorites from current farmer listings</p>
            </div>
            <Link to="/products" className="btn btn-secondary btn-sm">View All</Link>
          </div>
          <div className="grid grid-3">
            {featured.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
        </div>
      </section>

      {recentlyViewed.length > 0 && (
        <section className="section recently-viewed">
          <div className="container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '1.5rem' }}>
              <div>
                <h2 className="page-title">Recently Viewed</h2>
                <p className="page-subtitle" style={{ marginBottom: 0 }}>Keep exploring the mangoes you checked out last.</p>
              </div>
              <Link to="/products" className="btn btn-secondary btn-sm">Browse more</Link>
            </div>
            <div className="grid grid-3">
              {recentlyViewed.map(p => <ProductCard key={p.id} product={p} />)}
            </div>
          </div>
        </section>
      )}

      <section className="section promo-block" style={{ background: '#f8fafc' }}>
        <div className="container">
          <div className="hero-banner" style={{ gap: '1.5rem' }}>
            <div className="banner-card">
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '0.75rem' }}>
                <Leaf size={24} />
                <div>
                  <strong>Choose your mango</strong>
                  <div>Explore varieties by taste, texture, and origin.</div>
                </div>
              </div>
              <p style={{ margin: 0, color: '#334155' }}>
                Every farm and harvest is different. Check the product details and farmer profile before you order.
              </p>
              <Link to="/products" className="btn btn-primary" style={{ marginTop: '1rem' }}>Explore the harvest</Link>
            </div>

            <div className="banner-card">
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '0.75rem' }}>
                <MapPin size={24} />
                <div>
                  <strong>Delivery coverage</strong>
                  <div>Coverage has not been configured yet. Please confirm delivery with the farmer.</div>
                </div>
              </div>
              <form onSubmit={handlePincodeSubmit} className="promo-form">
                <input
                  className="form-control"
                  type="text"
                  maxLength={6}
                  value={pincode}
                  onChange={e => setPincode(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Enter 6-digit pincode"
                  style={{ minHeight: '48px' }}
                />
                <button type="submit" className="btn btn-secondary promo-form-button">
                  Check
                </button>
              </form>
              <p className="pincode-note" style={{ color: '#334155' }} role="status">{pincodeMessage}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Farmer CTA */}
      <section style={{ background: 'linear-gradient(135deg, #2d6a4f, #1b4332)', padding: '4rem 0', color: 'white', textAlign: 'center' }}>
        <div className="container">
          <h2 className="display-font" style={{ fontSize: '2.2rem', marginBottom: '1rem' }}>Are you a Mango Farmer?</h2>
          <p style={{ opacity: 0.85, maxWidth: 500, margin: '0 auto 2rem', fontSize: '1.05rem' }}>
            List your mangoes on Farm 2 Door and sell directly to customers at a price you choose.
          </p>
          <Link to="/register?role=farmer" className="btn btn-amber" style={{ padding: '0.9rem 2.5rem', fontSize: '1rem' }}>
            Start Selling Free →
          </Link>
        </div>
      </section>
    </div>
  );
}
