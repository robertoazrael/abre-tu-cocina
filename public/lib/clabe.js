// CLABE: la cuenta de 18 dígitos para recibir transferencias en México.
// El último dígito es de control: permite detectar un número mal copiado antes de que un cliente pague.

const BANCOS = {
  '002': 'Banamex', '012': 'BBVA', '014': 'Santander', '021': 'HSBC', '030': 'BanBajío', '036': 'Inbursa', '044': 'Scotiabank',
  '058': 'Banregio', '062': 'Afirme', '072': 'Banorte', '127': 'Banco Azteca', '137': 'BanCoppel', '166': 'Banco del Bienestar',
  '638': 'Nu México', '646': 'STP', '722': 'Mercado Pago', '728': 'Spin by OXXO',
};

export const soloDigitos = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 18);

export function clabeValida(v) {
  const d = String(v ?? '').replace(/\D/g, '');
  if (d.length !== 18) return false;
  const pesos = [3, 7, 1];
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += (Number(d[i]) * pesos[i % 3]) % 10;
  return (10 - (suma % 10)) % 10 === Number(d[17]);
}

/** Nombre del banco según los primeros 3 dígitos, o '' si no está en la lista (ella lo escribe). */
export const bancoDeClabe = (v) => BANCOS[soloDigitos(v).slice(0, 3)] || '';
