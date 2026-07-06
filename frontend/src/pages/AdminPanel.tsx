import React, { useState, useEffect } from 'react';
import api from '../api/axios';

export const AdminPanel: React.FC = () => {
  const [users, setUsers] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [activeTab, setActiveTab] = useState<'users' | 'logs'>('users');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [usersRes, logsRes] = await Promise.all([
        api.get('/admin/users'),
        api.get('/admin/audit-logs?limit=20'),
      ]);
      setUsers(usersRes.data.items || []);
      setLogs(logsRes.data.items || []);
    } catch (error: any) {
      console.error('Error fetching admin data:', error);
      setMessage('❌ Error al cargar datos del admin');
    } finally {
      setLoading(false);
    }
  };

  const toggleBlock = async (userId: string, currentStatus: string) => {
    const blocked = currentStatus === 'ACTIVE';
    try {
      await api.patch(`/admin/users/${userId}/block`, { blocked });
      setMessage(`✅ Usuario ${blocked ? 'bloqueado' : 'desbloqueado'} exitosamente`);
      fetchData();
      setTimeout(() => setMessage(''), 3000);
    } catch (error: any) {
      setMessage(`❌ ${error.response?.data?.message || 'Error al bloquear usuario'}`);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-4">
        <div className="bg-white p-6 rounded shadow">
          <p>Cargando datos del administrador...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-4">
      <h1 className="text-2xl font-bold mb-6 text-blue-600">⚙️ Panel de Administración</h1>

      {/* Mensajes */}
      {message && (
        <div className={`p-4 rounded mb-4 ${message.includes('✅') ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
          {message}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2 rounded transition ${activeTab === 'users' ? 'bg-blue-500 text-white' : 'bg-gray-200 hover:bg-gray-300'}`}
        >
          👥 Usuarios
        </button>
        <button
          onClick={() => setActiveTab('logs')}
          className={`px-4 py-2 rounded transition ${activeTab === 'logs' ? 'bg-blue-500 text-white' : 'bg-gray-200 hover:bg-gray-300'}`}
        >
          📋 Bitácora
        </button>
      </div>

      {/* Tab: Usuarios */}
      {activeTab === 'users' && (
        <div className="bg-white p-6 rounded shadow">
          <h2 className="text-xl font-semibold mb-4">👥 Usuarios Registrados</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50">
                  <th className="text-left p-2">Email</th>
                  <th className="text-left p-2">Nombre</th>
                  <th className="text-left p-2">Rol</th>
                  <th className="text-left p-2">Saldo</th>
                  <th className="text-left p-2">MFA</th>
                  <th className="text-left p-2">Estado</th>
                  <th className="text-left p-2">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center p-4 text-gray-500">No hay usuarios</td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="border-b hover:bg-gray-50">
                      <td className="p-2">{u.email}</td>
                      <td className="p-2">{u.fullName}</td>
                      <td className="p-2">
                        <span className={`px-2 py-1 rounded text-xs ${u.role === 'ADMIN' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="p-2 font-semibold">Bs {u.balance}</td>
                      <td className="p-2">
                        <span className={`px-2 py-1 rounded text-xs ${u.mfaEnabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                          {u.mfaEnabled ? '✅ Activado' : '❌ Desactivado'}
                        </span>
                      </td>
                      <td className="p-2">
                        <span className={`px-2 py-1 rounded text-xs ${u.status === 'ACTIVE' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                          {u.status}
                        </span>
                      </td>
                      <td className="p-2">
                        {u.role !== 'ADMIN' && (
                          <button
                            onClick={() => toggleBlock(u.id, u.status)}
                            className={`px-3 py-1 rounded text-white text-xs transition ${u.status === 'ACTIVE' ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600'}`}
                          >
                            {u.status === 'ACTIVE' ? '🔒 Bloquear' : '🔓 Desbloquear'}
                          </button>
                        )}
                        {u.role === 'ADMIN' && (
                          <span className="text-xs text-gray-400">No se puede bloquear</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Bitácora */}
      {activeTab === 'logs' && (
        <div className="bg-white p-6 rounded shadow">
          <h2 className="text-xl font-semibold mb-4">📋 Bitácora de Auditoría</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50">
                  <th className="text-left p-2">Acción</th>
                  <th className="text-left p-2">Usuario</th>
                  <th className="text-left p-2">Detalles</th>
                  <th className="text-left p-2">IP</th>
                  <th className="text-left p-2">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center p-4 text-gray-500">No hay registros de auditoría</td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id} className="border-b hover:bg-gray-50">
                      <td className="p-2">
                        <span className="px-2 py-1 rounded text-xs bg-gray-100">
                          {l.action}
                        </span>
                      </td>
                      <td className="p-2">{l.user?.email || 'Anónimo'}</td>
                      <td className="p-2">{l.details}</td>
                      <td className="p-2 text-xs text-gray-500">{l.ipAddress || 'N/A'}</td>
                      <td className="p-2 text-xs text-gray-500">{new Date(l.createdAt).toLocaleString()}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};