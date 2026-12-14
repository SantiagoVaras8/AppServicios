/**
 * Textos legales y política de guarda de datos (Ley 25.326 de Protección de Datos Personales).
 *
 * TODO EN UN SOLO ARCHIVO a propósito: antes de publicar la app hay que
 *   1) completar los datos del responsable marcados [A COMPLETAR],
 *   2) inscribir la base de datos en el Registro Nacional de Bases de Datos (AAIP),
 *   3) que un abogado revise estos textos y los plazos de RETENTION.
 * Cambiar algo de fondo en los textos implica subir LEGAL_VERSION: queda registrado qué versión aceptó cada persona.
 */

export const LEGAL_VERSION = '2026-12-10-borrador';

/** Responsable de la base de datos. */
export const DATA_CONTROLLER = {
  name: '[A COMPLETAR: razón social]',
  cuit: '[A COMPLETAR: CUIT]',
  address: '[A COMPLETAR: domicilio legal]',
  email: '[A COMPLETAR: email de contacto para privacidad]',
  aaipRegistration: '[A COMPLETAR: n.º de inscripción en el Registro Nacional de Bases de Datos]',
  jurisdiction: '[A COMPLETAR: tribunales competentes]',
  hosting: '[A COMPLETAR: proveedor y país donde se alojan los datos]',
} as const;

/** Plazos de guarda. Los aplica el backend (en producción, una tarea diaria del servidor). */
export const RETENTION = {
  /** Después de borrar la cuenta, el DNI y los documentos se eliminan a los N días (salvo denuncia abierta). */
  deletedAccountDays: 30,
  /** Documentos de solicitudes rechazadas o retiradas */
  rejectedApplicationDays: 90,
  /** Validez del certificado de antecedentes para seguir trabajando */
  criminalRecordValidityMonths: 12,
  /** Desde cuántos días antes del vencimiento se avisa y se puede renovar */
  criminalRecordRenewWindowDays: 30,
} as const;

export const DAY_MS = 86_400_000;

export function addMonths(ms: number, months: number) {
  const d = new Date(ms);
  d.setMonth(d.getMonth() + months);
  return d.getTime();
}

export type LegalDocId = 'terms' | 'privacy' | 'rights';

export type LegalDoc = {
  title: string;
  summary: string;
  sections: { title: string; body: string[] }[];
};

const C = DATA_CONTROLLER;
const R = RETENTION;

/** Leyenda obligatoria (Disposición DNPDP 10/2008). */
export const AAIP_NOTICE =
  'El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley N° 25.326. La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.';

export const LEGAL_DOCS: Record<LegalDocId, LegalDoc> = {
  terms: {
    title: 'Términos y condiciones',
    summary: 'Las reglas para usar la app, pedir servicios y trabajar.',
    sections: [
      {
        title: '1. Quiénes somos',
        body: [
          `Oficios y Servicios es una plataforma operada por ${C.name}, CUIT ${C.cuit}, con domicilio en ${C.address}. Conecta a personas que necesitan un servicio con trabajadores independientes que lo ofrecen.`,
          'No somos empleadores de los prestadores ni parte del acuerdo entre cliente y prestador: cada trabajo lo acuerdan ellos (precio, horario y forma de pago).',
        ],
      },
      {
        title: '2. Tu cuenta',
        body: [
          'Para usar la app tenés que ser mayor de 18 años, registrarte con datos reales y verificar tu email, tu teléfono y tu identidad con las fotos de tu DNI.',
          'La cuenta es personal e intransferible. Sos responsable de cuidar tu contraseña y de lo que se haga con tu cuenta.',
        ],
      },
      {
        title: '3. Trabajar como prestador',
        body: [
          'Para recibir pedidos tenés que enviar una solicitud con tus datos de trabajo y documentación. Una persona de nuestro equipo la revisa y decide si te da el alta. Podemos pedirte más información o rechazarla.',
          `Tu certificado de antecedentes penales tiene que renovarse cada ${R.criminalRecordValidityMonths} meses. Si vence, dejás de recibir pedidos hasta renovarlo.`,
          'Mientras estés en modo trabajo te pueden llegar pedidos las 24 horas. Podés dejar de trabajar cuando quieras desde Cuenta > Ofrecer servicios.',
          'Declarás que los datos y fotos que enviaste son reales, propios y actuales. Enviar información falsa es motivo de baja definitiva.',
        ],
      },
      {
        title: '4. Conducta, denuncias y suspensiones',
        body: [
          'Está prohibido agredir, acosar, discriminar, robar, cobrar de más de lo acordado o usar la app para fines distintos a los servicios publicados.',
          'Los clientes pueden denunciar a un prestador desde el pedido. Una persona del equipo revisa cada denuncia.',
          'Ante una denuncia o un incumplimiento podemos suspender a un prestador por un tiempo (con fecha de fin) o darlo de baja en forma definitiva. Siempre le informamos el motivo por email. Si no está de acuerdo, puede escribirnos a ' +
            `${C.email} para pedir que se revise la decisión.`,
        ],
      },
      {
        title: '5. Pagos',
        body: ['Por ahora los trabajos se pagan en efectivo, directamente al prestador. La app no cobra comisiones.'],
      },
      {
        title: '6. Responsabilidad',
        body: [
          'Verificamos la identidad y la documentación de los prestadores, pero no garantizamos el resultado de cada trabajo. Ante una emergencia o un delito, llamá al 911.',
          '[A COMPLETAR por un abogado: límites de responsabilidad, defensa del consumidor (Ley 24.240) y resolución de conflictos.]',
        ],
      },
      {
        title: '7. Cambios y jurisdicción',
        body: [
          'Si cambiamos estos términos te avisamos en la app antes de que rijan.',
          `Ante un conflicto se aplica la ley argentina y son competentes ${C.jurisdiction}.`,
        ],
      },
    ],
  },

  privacy: {
    title: 'Política de privacidad',
    summary: 'Qué datos tuyos guardamos, para qué, cuánto tiempo y quién los ve.',
    sections: [
      {
        title: 'Responsable de los datos',
        body: [
          `${C.name}, CUIT ${C.cuit}, domicilio ${C.address}. Contacto: ${C.email}. Base de datos inscripta en el Registro Nacional de Bases de Datos con el número ${C.aaipRegistration}.`,
        ],
      },
      {
        title: 'Qué datos guardamos',
        body: [
          'Todos: nombre, email, teléfono, contraseña (cifrada, nunca en texto plano), ubicación mientras usás la app y fotos del frente y dorso de tu DNI.',
          'Prestadores, además: dirección y fotos del lugar de trabajo y herramientas, CUIT, matrícula, constancias de capacitación, certificado de antecedentes penales, fotos de trabajos y, si corresponde, patente y fotos del vehículo.',
          'Uso de la app: pedidos, ofertas, mensajes del chat, recorrido del prestador durante un trabajo y denuncias.',
        ],
      },
      {
        title: 'Datos sensibles',
        body: [
          'Las fotos de tu DNI se usan para verificar tu identidad, incluida una futura verificación facial (dato biométrico). Solo las tratamos con tu consentimiento expreso, que das al registrarte.',
          'El certificado de antecedentes penales lo entregás vos voluntariamente para trabajar como prestador. Lo ve solo el equipo de revisión y se borra según los plazos de abajo.',
        ],
      },
      {
        title: 'Para qué los usamos',
        body: [
          'Para crear y proteger tu cuenta, conectar pedidos con prestadores cercanos, mostrar el recorrido durante un trabajo, revisar solicitudes y denuncias, avisarte por email y SMS, y cumplir obligaciones legales.',
          'No vendemos tus datos ni los usamos para publicidad de terceros.',
        ],
      },
      {
        title: 'Quién los ve',
        body: [
          'Los otros usuarios ven solo tu nombre y, durante un trabajo, la ubicación necesaria. Tu teléfono, email y documentos no se muestran.',
          'El equipo de revisión ve los documentos de las solicitudes y las denuncias. Cada vez que alguien abre un DNI o un documento queda registrado.',
          `Proveedores que nos ayudan a operar (alojamiento, envío de emails y SMS): ${C.hosting}. [A COMPLETAR: si los servidores están fuera de Argentina, informar la transferencia internacional.]`,
          'Autoridades, solo ante un pedido formal de un juez o fiscal.',
        ],
      },
      {
        title: 'Cuánto tiempo los guardamos',
        body: [
          'Mientras tu cuenta esté activa.',
          `Si borrás tu cuenta: tus datos de perfil se anonimizan en el momento, y el DNI y los documentos se eliminan a los ${R.deletedAccountDays} días. Si hay una denuncia abierta que te involucra, se conservan hasta resolverla.`,
          `Solicitudes para trabajar rechazadas: los documentos se eliminan a los ${R.rejectedApplicationDays} días de la decisión.`,
          `Certificado de antecedentes: vale ${R.criminalRecordValidityMonths} meses; al renovarlo se borra el anterior.`,
          'Los registros de decisiones y denuncias (sin documentos) se conservan para poder responder reclamos.',
        ],
      },
      {
        title: 'Tus derechos',
        body: [
          'Podés pedir acceso, rectificación, actualización o supresión de tus datos (ver "Tus derechos sobre tus datos"). Podés borrar tu cuenta desde la app en cualquier momento.',
          AAIP_NOTICE,
        ],
      },
    ],
  },

  rights: {
    title: 'Tus derechos sobre tus datos',
    summary: 'Acceso, rectificación y supresión (Ley 25.326), y cómo ejercerlos.',
    sections: [
      {
        title: 'Acceso',
        body: [
          `Podés pedirnos una copia de los datos que tenemos sobre vos escribiendo a ${C.email} desde el email de tu cuenta. Respondemos dentro de los 10 días corridos.`,
        ],
      },
      {
        title: 'Rectificación y actualización',
        body: [
          'Tu nombre, teléfono y ubicación los cambiás vos desde Cuenta > Datos personales (el teléfono nuevo se confirma con un código por SMS).',
          `Para corregir otro dato escribinos a ${C.email}. Lo resolvemos dentro de los 5 días hábiles.`,
        ],
      },
      {
        title: 'Supresión (borrar tu cuenta)',
        body: [
          'Desde Cuenta > Legal > Borrar mi cuenta. Se cierra tu sesión, se cancelan tus pedidos abiertos y tus datos de perfil se anonimizan en el momento.',
          `El DNI y los documentos se eliminan a los ${R.deletedAccountDays} días, salvo que haya una denuncia abierta que te involucre.`,
        ],
      },
      {
        title: 'Revocar el consentimiento',
        body: [
          'Podés revocar tu consentimiento en cualquier momento borrando tu cuenta. Sin el DNI no podemos verificar tu identidad, así que no se puede seguir usando la app sin él.',
        ],
      },
      {
        title: 'Reclamos',
        body: [AAIP_NOTICE],
      },
    ],
  },
};

export function isLegalDocId(value: unknown): value is LegalDocId {
  return value === 'terms' || value === 'privacy' || value === 'rights';
}
