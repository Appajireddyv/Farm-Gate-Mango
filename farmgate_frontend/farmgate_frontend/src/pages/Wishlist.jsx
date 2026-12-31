import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { productsAPI } from '../api';
import ProductCard from '../components/ProductCard';
import useWishlist from '../context/useWishlist';

export default function Wishlist() {
  const { ids } = useWishlist();
  const [products, setProducts] = useState([]);
  const [error, setError] = useState('');
  const [loadedIds, setLoadedIds] = useState(null);
  const loading = loadedIds !== ids.join(',');

  useEffect(() => {
    let active = true;
    Promise.all(ids.map(id => productsAPI.detail(id).then(response => response.data).catch(() => null)))
      .then(items => {
        if (active) {
          setProducts(items.filter(Boolean));
          setError('');
          setLoadedIds(ids.join(','));
        }
      })
      .catch(() => {
        if (active) {
          setError('Could not load your saved mangoes. Please try again.');
          setLoadedIds(ids.join(','));
        }
      });

    return () => { active = false; };
  }, [ids]);

  return (
    <div className="container section">
      <h1 className="page-title">Your saved mangoes</h1>
      <p className="page-subtitle">A personal list saved in this browser.</p>
      {loading ? <div className="spinner" /> : error ? (
        <div className="empty-state"><p>{error}</p></div>
      ) : products.length ? (
        <div className="grid grid-3">
          {products.map(product => <ProductCard key={product.id} product={product} />)}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-state-icon">♡</div>
          <h3>No saved mangoes yet</h3>
          <p style={{ marginBottom: '1.5rem' }}>Tap the heart on a mango to keep it here.</p>
          <Link to="/products" className="btn btn-primary">Explore mangoes</Link>
        </div>
      )}
    </div>
  );
}
