import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';

export const Dashboard: React.FC = () => {
  const { user } = useAuth();
  const [balance, setBalance] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [topupAmount, setTopupAmount] = useState('');
  const [transferData, setTransferData] = useState({ destinatario: '', monto: '', descripcion: '' });
  const [pendingTransfer, setPendingTransfer] = useState<any>(null);
  const [totpCode, setTotpCode] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      await Promise.all([fetchBalance(), fetchHistory()]);
    } catch (err) {
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchBalance = async () => {
    try {
      const balanceRes = await api.get('/wallet');
      setBalance(balanceRes.data.balance);
    } catch (err) {
      console.error('Error fetching balance:', err);
    }
  };

  const fetchHistory = async () => {
    try {
      const historyRes = await api.get('/transactions?limit=10');
      setTransactions(historyRes.data.items || []);
    } catch (err) {
      console.error('Error fetching history:', err);
    }
  };

  const handleTopUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setLoading(true);
    try {
      const response = await api.post('/wallet/topup', {
        amount: parseFloat(topupAmount),
        description: 'Recarga de saldo'
      });
      setMessage(`✅ ${response.data.message} - Nuevo saldo: Bs ${response.data.newBalance.toFixed(2)}`);
      setBalance(response.data.newBalance);
      setTopupAmount('');
      await fetchHistory();
    } catch (err: any) {
      setMessage(`❌ ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setLoading(true);
    try {
      const response = await api.post('/transfers', {
        destinatario: transferData.destinatario,
        monto: parseFloat(transferData.monto),
        descripcion: transferData.descripcion,
      }, {
        headers: {
          'Idempotency-Key': crypto.randomUUID()
        }
      });
      
      if (response.data.requiresTOTP) {
        setPendingTransfer(response.data);
        setMessage(`🔐 Transferencia de Bs ${transferData.monto} a ${response.data.recipient?.name || transferData.destinatario} requiere verificación TOTP`);
        setLoading(false);
        return;
      }
      
      const recipientName = response.data.recipient?.name || transferData.destinatario;
      setMessage(`✅ Transferencia de Bs ${transferData.monto} a ${recipientName} completada exitosamente`);
      
      if (response.data.newBalance !== undefined) {
        setBalance(response.data.newBalance);
      } else {
        await fetchBalance();
      }
      
      setTransferData({ destinatario: '', monto: '', descripcion: '' });
      await fetchHistory();
      
    } catch (err: any) {
      setMessage(`❌ ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setLoading(true);
    try {
      const response = await api.post(`/transfers/${pendingTransfer.transactionId}/confirm`, {
        totpCode
      });
      
      setMessage(`✅ ${response.data.message}`);
      
      if (response.data.newBalance !== undefined) {
        setBalance(response.data.newBalance);
      } else {
        await fetchBalance();
      }
      
      setPendingTransfer(null);
      setTotpCode('');
      await fetchHistory();
      
    } catch (err: any) {
      setMessage(`❌ ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  if (loading && balance === null) {
    return <div className="max-w-4xl mx-auto p-4">Cargando...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto p-4">
      <h1 className="text-2xl font-bold mb-6">Bienvenido, {user?.fullName}</h1>
      
      <div className="bg-blue-50 p-6 rounded-lg mb-6">
        <h2 className="text-lg font-semibold">Saldo Disponible</h2>
        <p className="text-3xl font-bold text-blue-600">
          Bs {balance !== null ? balance.toFixed(2) : '0.00'}
        </p>
      </div>

      {message && (
        <div className={`p-4 rounded mb-4 ${message.includes('✅') ? 'bg-green-100 text-green-700' : message.includes('❌') ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>
          {message}
        </div>
      )}

      <div className="bg-white p-6 rounded shadow mb-6">
        <h3 className="text-lg font-semibold mb-4">💰 Recargar Saldo</h3>
        <form onSubmit={handleTopUp} className="flex gap-4">
          <input
            type="number"
            placeholder="Monto en Bs"
            value={topupAmount}
            onChange={(e) => setTopupAmount(e.target.value)}
            className="flex-1 p-2 border rounded"
            min="0.01"
            step="0.01"
            required
          />
          <button type="submit" className="bg-green-500 text-white px-6 py-2 rounded hover:bg-green-600">
            Recargar
          </button>
        </form>
      </div>

      <div className="bg-white p-6 rounded shadow mb-6">
        <h3 className="text-lg font-semibold mb-4">📤 Enviar Dinero</h3>
        <form onSubmit={handleTransfer} className="space-y-4">
          <input
            type="text"
            placeholder="Correo o teléfono del destinatario"
            value={transferData.destinatario}
            onChange={(e) => setTransferData({...transferData, destinatario: e.target.value})}
            className="w-full p-2 border rounded"
            required
          />
          <input
            type="number"
            placeholder="Monto (1-5000 Bs)"
            value={transferData.monto}
            onChange={(e) => setTransferData({...transferData, monto: e.target.value})}
            className="w-full p-2 border rounded"
            min="1"
            max="5000"
            step="0.01"
            required
          />
          <input
            type="text"
            placeholder="Descripción (opcional)"
            value={transferData.descripcion}
            onChange={(e) => setTransferData({...transferData, descripcion: e.target.value})}
            className="w-full p-2 border rounded"
          />
          <button type="submit" className="w-full bg-blue-500 text-white p-2 rounded hover:bg-blue-600">
            Enviar Transferencia
          </button>
        </form>
      </div>

      {pendingTransfer && (
        <div className="bg-yellow-50 p-6 rounded shadow mb-6 border border-yellow-300">
          <h3 className="text-lg font-semibold mb-4">🔐 Confirmar Transferencia</h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <p><strong>Monto:</strong> Bs {pendingTransfer.amount}</p>
              <p><strong>Destinatario:</strong> {pendingTransfer.recipient?.name}</p>
              <p><strong>Destino:</strong> {pendingTransfer.recipient?.email}</p>
              <p className="text-sm text-gray-500 mt-2">
                ⏰ Expira: {pendingTransfer.expiresAt ? new Date(pendingTransfer.expiresAt).toLocaleTimeString() : 'N/A'}
              </p>
            </div>

            {pendingTransfer.qrCode && (
              <div className="text-center">
                <p className="text-sm font-medium mb-2">📱 Escanea con Google Authenticator</p>
                <img 
                  src={pendingTransfer.qrCode} 
                  alt="QR para TOTP" 
                  className="mx-auto w-48 h-48 border rounded bg-white p-2"
                />
                <p className="text-xs text-gray-500 mt-1">
                  O usa el código: <strong className="text-blue-600">123456</strong>
                </p>
              </div>
            )}
          </div>

          <form onSubmit={handleConfirmTransfer} className="flex gap-4 mt-4">
            <input
              type="text"
              placeholder="Código TOTP de 6 dígitos"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              className="flex-1 p-2 border rounded"
              maxLength={6}
              required
            />
            <button type="submit" className="bg-orange-500 text-white px-6 py-2 rounded hover:bg-orange-600">
              Confirmar
            </button>
          </form>
        </div>
      )}

      <div className="bg-white p-6 rounded shadow">
        <h3 className="text-lg font-semibold mb-4">📋 Transacciones Recientes</h3>
        <div className="space-y-2">
          {transactions.length === 0 ? (
            <p className="text-gray-500">No hay transacciones</p>
          ) : (
            transactions.map((t: any) => (
              <div key={t.id} className="flex justify-between items-center border-b py-2">
                <div>
                  <p className="font-medium">{t.type}</p>
                  <p className="text-sm text-gray-500">{t.description}</p>
                  {t.counterparty && (
                    <p className="text-xs text-gray-400">
                      {t.type === 'SENT' ? '📤 Para: ' : '📥 De: '}{t.counterparty}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className={`font-bold ${t.type === 'SENT' ? 'text-red-500' : t.type === 'TOPUP' ? 'text-green-500' : 'text-green-500'}`}>
                    {t.type === 'SENT' ? '-' : '+'} Bs {t.amount?.toFixed(2) || 0}
                  </p>
                  <p className="text-xs text-gray-400">{new Date(t.createdAt).toLocaleString()}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};