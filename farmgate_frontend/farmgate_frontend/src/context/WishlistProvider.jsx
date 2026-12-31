import { useEffect, useState } from 'react';
import { WishlistContext } from './wishlistContext';

function readSavedIds() {
  try {
    const saved = JSON.parse(localStorage.getItem('farmgate_wishlist') || '[]');
    return Array.isArray(saved) ? saved.filter(id => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

export function WishlistProvider({ children }) {
  const [ids, setIds] = useState(readSavedIds);

  useEffect(() => {
    localStorage.setItem('farmgate_wishlist', JSON.stringify(ids));
  }, [ids]);

  const toggle = id => setIds(current => (
    current.includes(id)
      ? current.filter(savedId => savedId !== id)
      : [...current, id]
  ));

  return (
    <WishlistContext.Provider value={{ ids, toggle, isSaved: id => ids.includes(id) }}>
      {children}
    </WishlistContext.Provider>
  );
}
