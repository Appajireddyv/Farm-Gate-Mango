import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { Heart, ShoppingCart, User, LogOut, Plus, LayoutDashboard, Menu, X } from 'lucide-react';
import logo from '../assets/logo.jpeg';
import { resolveMediaUrl } from '../api';
import toast from 'react-hot-toast';
import useWishlist from '../context/useWishlist';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { itemCount } = useCart();
  const { ids: wishlistIds } = useWishlist();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const initials = user
    ? `${user.first_name?.[0] || ''}${user.last_name?.[0] || user.username?.[0] || ''}`.toUpperCase()
    : '';
  const profilePic = resolveMediaUrl(user?.profile_pic);

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/', { replace: true });
    } catch {
      toast.error('Could not complete logout. Please try again.');
    }
  };
  const toggleMenu = () => setMenuOpen(open => !open);

  return (
    <nav className="navbar">
      <Link to="/" className="navbar-brand display-font">
        <img src={logo} alt="Farm 2 Door logo" className="navbar-logo" />
        Farm <span className="brand-highlight">2</span> Door
      </Link>
      <button type="button" className="menu-toggle" onClick={toggleMenu} aria-expanded={menuOpen} aria-label="Toggle navigation">
        {menuOpen ? <X size={20} /> : <Menu size={20} />}
      </button>
      <div className={`nav-links${menuOpen ? ' open' : ''}`}>
        {(!user || user.role === 'customer') && (
          <Link to="/products" onClick={() => setMenuOpen(false)}>Shop</Link>
        )}
        {(!user || user.role === 'customer') && (
          <Link to="/wishlist" className="nav-icon-link" onClick={() => setMenuOpen(false)} aria-label="Saved mangoes">
            <Heart size={20} />
            {wishlistIds.length > 0 && <span className="cart-badge">{wishlistIds.length}</span>}
          </Link>
        )}
        {(!user || user.role === 'customer') && (
          <>
            {!user && <>
              <Link to="/login" onClick={() => setMenuOpen(false)}>Login</Link>
              <Link to="/register" className="btn btn-primary btn-sm" onClick={() => setMenuOpen(false)}>Join Free</Link>
            </>}
            {user && user.role === 'customer' && <>
              <Link to="/cart" className="nav-icon-link" onClick={() => setMenuOpen(false)}>
                <ShoppingCart size={20} />
                {itemCount > 0 && <span className="cart-badge">{itemCount}</span>}
              </Link>
              <Link to="/orders" onClick={() => setMenuOpen(false)}>My Orders</Link>
              <Link to="/profile" className="navbar-profile-link" onClick={() => setMenuOpen(false)} title="Open profile">
                <span className="navbar-avatar">
                  {profilePic
                    ? <img src={profilePic} alt="Profile" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                    : initials || <User size={16} />}
                </span>
              </Link>
              <button onClick={() => { setMenuOpen(false); handleLogout(); }} className="btn btn-sm btn-secondary"><LogOut size={14} /> Logout</button>
            </>}
          </>
        )}
        {user && user.role === 'farmer' && <>
          <Link to="/farmer/dashboard" onClick={() => setMenuOpen(false)}>
            <LayoutDashboard size={18} /> Dashboard
          </Link>
          <Link to="/farmer/products/add" onClick={() => setMenuOpen(false)}>
            <Plus size={18} /> Add Product
          </Link>
          <Link to="/profile" className="navbar-profile-link" onClick={() => setMenuOpen(false)} title="Open profile">
            <span className="navbar-avatar">
              {profilePic
                ? <img src={profilePic} alt="Profile" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                : initials || <User size={16} />}
            </span>
          </Link>
          <button onClick={() => { setMenuOpen(false); handleLogout(); }} className="btn btn-sm btn-secondary"><LogOut size={14} /> Logout</button>
        </>}
      </div>
    </nav>
  );
}
