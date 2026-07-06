import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export const Header: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header className="bg-blue-600 text-white shadow-lg">
      <div className="max-w-6xl mx-auto px-4 py-3 flex justify-between items-center">
        <div className="flex items-center gap-6">
          <h1 className="text-xl font-bold">🔐 SecureWallet</h1>
          {user && (
            <nav className="flex gap-4">
              <button
                onClick={() => navigate('/dashboard')}
                className="hover:text-blue-200 transition"
              >
                Dashboard
              </button>
              {user.role === 'ADMIN' && (
                <button
                  onClick={() => navigate('/admin')}
                  className="hover:text-blue-200 transition text-yellow-300"
                >
                  ⚙️ Admin
                </button>
              )}
            </nav>
          )}
        </div>
        <div className="flex items-center gap-4">
          {user && (
            <>
              <span className="text-sm">
                👤 {user.fullName} ({user.role})
              </span>
              <button
                onClick={handleLogout}
                className="bg-red-500 hover:bg-red-600 px-3 py-1 rounded text-sm transition"
              >
                Cerrar Sesión
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};