import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export const Login: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [userId, setUserId] = useState('');
  const { login, verifyMfa } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const result = await login(email, password);
      if (result.requiresMFA) {
        setMfaRequired(true);
        setUserId(result.userId);
      } else {
        navigate('/dashboard');
      }
    } catch (err: any) {
      const message = err.response?.data?.message || err.message || 'Error al iniciar sesión';
      
      if (message.includes('bloqueada') || message.includes('bloqueado')) {
        setError('🚫 ' + message);
      } else if (message.includes('intentos') || message.includes('temporalmente')) {
        setError('⏳ ' + message);
      } else {
        setError('❌ ' + message);
      }
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await verifyMfa(userId, mfaToken);
      navigate('/dashboard');
    } catch (err: any) {
      const message = err.response?.data?.message || 'Código TOTP inválido';
      setError('❌ ' + message);
    }
  };

  if (mfaRequired) {
    return (
      <div className="max-w-md mx-auto mt-10">
        <div className="bg-white p-8 rounded shadow">
          <h2 className="text-2xl font-bold mb-6">🔐 Verificación en dos pasos</h2>
          <p className="mb-4">Ingresa el código de 6 dígitos de Google Authenticator</p>
          <form onSubmit={handleMfaSubmit}>
            <input
              type="text"
              placeholder="Código de 6 dígitos"
              value={mfaToken}
              onChange={(e) => setMfaToken(e.target.value)}
              className="w-full p-2 border rounded mb-4"
              maxLength={6}
              required
            />
            {error && <p className="text-red-500 text-sm mb-4">{error}</p>}
            <button type="submit" className="w-full bg-blue-500 text-white p-2 rounded hover:bg-blue-600">
              Verificar
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto mt-10">
      <div className="bg-white p-8 rounded shadow">
        <h2 className="text-2xl font-bold mb-6 text-center">🔐 Iniciar Sesión</h2>
        
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">Correo Electrónico</label>
            <input
              type="email"
              placeholder="ejemplo@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">Contraseña</label>
            <input
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full p-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          
          {/* ✅ MENSAJES DE ERROR MEJORADOS */}
          {error && (
            <div className={`p-3 rounded mb-4 text-sm ${
              error.includes('🚫') ? 'bg-red-100 text-red-700 border border-red-300' :
              error.includes('⏳') ? 'bg-yellow-100 text-yellow-700 border border-yellow-300' :
              'bg-red-100 text-red-700 border border-red-300'
            }`}>
              {error}
            </div>
          )}
          
          <button 
            type="submit" 
            className="w-full bg-blue-500 text-white p-2 rounded hover:bg-blue-600 transition"
          >
            Iniciar Sesión
          </button>
        </form>
        
        {/* ENLACE A REGISTRO */}
        <div className="mt-4 text-center">
          <p className="text-sm text-gray-600">
            ¿No tienes cuenta?{' '}
            <Link to="/register" className="text-blue-500 hover:text-blue-700 font-semibold">
              Regístrate aquí
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};