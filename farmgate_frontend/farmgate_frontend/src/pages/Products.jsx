import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { productsAPI } from '../api';
import ProductCard from '../components/ProductCard';
import { Search } from 'lucide-react';

export default function Products() {
  const location = useLocation();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => new URLSearchParams(location.search).get('search') || '');
  const [category, setCategory] = useState(() => new URLSearchParams(location.search).get('category') || '');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ count: 0, next: null, previous: null });

  // Auto-scroll when navigating from AI assistant
  useEffect(() => {
    if (!loading && sessionStorage.getItem('scrollFromAI')) {
      sessionStorage.removeItem('scrollFromAI');
      setTimeout(() => {
        window.scrollTo({ top: document.body.scrollHeight * 0.3, behavior: 'smooth' });
      }, 100);
    }
  }, [loading]);

  useEffect(() => {
    productsAPI.list({ category: category || undefined, search: search || undefined, sort, page })
      .then(res => {
        setProducts(res.data.results || []);
        setPageInfo({ count: res.data.count, next: res.data.next, previous: res.data.previous });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [category, search, sort, page]);

  const changeCategory = value => {
    setCategory(value);
    setPage(1);
  };
  const changeSearch = value => {
    setSearch(value);
    setPage(1);
  };
  const changeSort = value => {
    setSort(value);
    setPage(1);
  };

  const filtered = products.filter(p => p.name.toLowerCase().includes(search.toLowerCase()) || p.farmer_name.toLowerCase().includes(search.toLowerCase()));

  const categories = [
    { value: '', label: 'All Varieties' },
    { value: 'alphonso', label: '🥭 Alphonso' },
    { value: 'kesar', label: '🍊 Kesar' },
    { value: 'dasheri', label: '🥭 Dasheri' },
    { value: 'langra', label: '🥭 Langra' },
    { value: 'totapuri', label: '🍋 Totapuri' },
    { value: 'other', label: '🥭 Other' },
  ];

  return (
    <div className="container section">
      <h1 className="page-title">Fresh Mangoes</h1>
      <p className="page-subtitle">Directly from farms across India · No middlemen</p>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '2rem', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1', minWidth: '200px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }} />
          <input className="form-control" style={{ paddingLeft: '2.2rem' }} placeholder="Search mangoes or farmers..." value={search} onChange={e => changeSearch(e.target.value)} />
        </div>
        <select
          className="form-select"
          value={sort}
          onChange={e => changeSort(e.target.value)}
          aria-label="Sort mangoes"
          style={{ width: 'auto', minWidth: '170px' }}
        >
          <option value="newest">Newest first</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
          <option value="rating">Highest rated</option>
        </select>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {categories.map(c => (
          <button key={c.value} onClick={() => changeCategory(c.value)}
              style={{ padding: '0.5rem 1rem', borderRadius: '50px', border: '2px solid', fontSize: '0.85rem', cursor: 'pointer', fontWeight: 600, transition: 'all 0.2s',
                background: category === c.value ? '#2d6a4f' : 'white', borderColor: category === c.value ? '#2d6a4f' : '#e5e7eb',
                color: category === c.value ? 'white' : '#374151' }}>
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? <div className="spinner" /> :
        filtered.length === 0 ?
        <div className="empty-state"><div className="empty-state-icon">🔍</div><p>No mangoes found. Try different filters.</p></div> :
        <>
          <div style={{ marginBottom: '1rem', color: '#6b7280', fontSize: '0.9rem' }}>{pageInfo.count} varieties available</div>
          <div className="grid grid-3">
            {filtered.map(p => <ProductCard key={p.id} product={p} />)}
          </div>
          {(pageInfo.previous || pageInfo.next) && (
            <div className="catalog-pagination">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!pageInfo.previous}
                onClick={() => setPage(current => Math.max(1, current - 1))}
              >
                Previous
              </button>
              <span>Page {page}</span>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!pageInfo.next}
                onClick={() => setPage(current => current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      }
    </div>
  );
}
