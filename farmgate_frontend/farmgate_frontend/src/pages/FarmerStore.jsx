import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BadgeCheck, MapPin } from 'lucide-react';
import toast from 'react-hot-toast';
import { authAPI, productsAPI, resolveMediaUrl } from '../api';
import ProductCard from '../components/ProductCard';

export default function FarmerStore() {
  const { id } = useParams();
  const [farmer, setFarmer] = useState(null);
  const [products, setProducts] = useState([]);
  const [totalProductCount, setTotalProductCount] = useState(0);
  const [nextProductPage, setNextProductPage] = useState(2);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      authAPI.getFarmer(id),
      productsAPI.list({ farmer: id, page_size: 48 }),
    ])
      .then(([farmerResponse, productResponse]) => {
        if (!active) return;
        setFarmer(farmerResponse.data);
        setProducts(productResponse.data.results || []);
        setTotalProductCount(productResponse.data.count || 0);
        setHasMoreProducts(Boolean(productResponse.data.next));
        setNextProductPage(2);
      })
      .catch(() => {
        if (active) setError('This farmer store could not be found or loaded. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [id]);

  const loadMoreProducts = async () => {
    setLoadingMore(true);
    try {
      const response = await productsAPI.list({
        farmer: id,
        page: nextProductPage,
        page_size: 48,
      });
      setProducts(current => [...current, ...(response.data.results || [])]);
      setHasMoreProducts(Boolean(response.data.next));
      setNextProductPage(current => current + 1);
    } catch {
      toast.error('Could not load more products from this farmer.');
    } finally {
      setLoadingMore(false);
    }
  };

  if (loading) return <div className="spinner" style={{ marginTop: '4rem' }} />;
  if (error || !farmer) {
    return (
      <div className="container section">
        <div className="empty-state">
          <p>{error || 'This farmer profile could not be found.'}</p>
          <Link to="/products" className="btn btn-primary">Browse products</Link>
        </div>
      </div>
    );
  }

  const name = [farmer.first_name, farmer.last_name].filter(Boolean).join(' ') || farmer.username;
  const location = [farmer.village, farmer.district, farmer.state].filter(Boolean).join(', ');
  const photo = resolveMediaUrl(farmer.profile_pic);

  return (
    <div className="container section farmer-store-page">
      <div className="farmer-store-hero">
        <div className="farmer-store-avatar">
          {photo ? <img src={photo} alt="" /> : <span aria-hidden="true">🌾</span>}
        </div>
        <div>
          <span className="farmer-store-eyebrow">Meet your grower</span>
          <h1 className="page-title">
            {name}
            {farmer.is_verified && <BadgeCheck className="verified-icon" size={23} aria-label="Phone verified" />}
          </h1>
          {location && <p className="farmer-store-location"><MapPin size={16} /> {location}</p>}
          {farmer.is_verified && <span className="badge badge-green">Phone verified</span>}
          {farmer.bio && <p className="farmer-store-bio">{farmer.bio}</p>}
        </div>
      </div>

      <div className="farmer-store-products-heading">
        <div>
          <h2 className="page-title">From this farm</h2>
          <p className="page-subtitle">{products.length} of {totalProductCount} available {totalProductCount === 1 ? 'product' : 'products'}</p>
        </div>
      </div>
      {products.length ? (
        <>
          <div className="grid grid-3">
            {products.map(product => <ProductCard key={product.id} product={product} />)}
          </div>
          {hasMoreProducts && (
            <div className="farmer-store-load-more">
              <button type="button" className="btn btn-secondary" onClick={loadMoreProducts} disabled={loadingMore}>
                {loadingMore ? 'Loading...' : 'Load more products'}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="empty-state"><p>This farmer has no products available right now.</p></div>
      )}
    </div>
  );
}
