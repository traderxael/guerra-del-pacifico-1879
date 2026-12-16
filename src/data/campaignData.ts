import { BattleId, Faction } from '../types/game';

/**
 * Modo Campaña «La Historia 1879–1884».
 * Capítulos redactados desde docs/INVESTIGACION_GUERRA_DEL_PACIFICO.md
 * (datos verificados; las cifras disputadas se dan como rangos).
 * Los capítulos con `playableBattle` lanzan el simulador 3D correspondiente;
 * el resto son episodios narrativos que conectan las tres batallas jugables
 * con la guerra completa, a la manera del mapa de campaña de Total War.
 */
export interface CampaignChapter {
  id: string;
  dateLabel: string;
  title: string;
  place: string;
  summary: string;
  commanders: { label: string; detail: string }[];
  keyFacts: string[];
  historicalOutcome: string;
  playableBattle?: BattleId;
  quote?: { speaker: string; text: string };
}

export const CAMPAIGN_CHAPTERS: CampaignChapter[] = [
  {
    id: 'antofagasta',
    dateLabel: '1878 — 14 de febrero de 1879',
    title: 'El impuesto de los diez centavos',
    place: 'Antofagasta · Desierto de Atacama',
    summary:
      'Bolivia grava el salitre de la Compañía de Salitres y Ferrocarril de Antofagasta con 10 centavos por quintal, violando la cláusula de 25 años sin nuevos impuestos del Tratado de 1874. Chile había renunciado a la mitad de los ingresos del Litoral a cambio de esa garantía. Al fijarse el remate de los bienes de la compañía, el presidente Aníbal Pinto ordena ocupar el puerto: el 14 de febrero de 1879, 200 soldados chilenos desembarcan sin resistencia entre una población mayoritariamente chilena.',
    commanders: [
      { label: 'Chile', detail: 'Presidente Aníbal Pinto; ocupación al mando del coronel Emilio Sotomayor' },
      { label: 'Bolivia', detail: 'Presidente Hilarión Daza; rescinde la licencia y ordena el remate' },
      { label: 'Perú', detail: 'Presidente Mariano Ignacio Prado; mediación de José Antonio de Lavalle, sin éxito' },
    ],
    keyFacts: [
      'Tratado de 1874: límite en el paralelo 24°S y 25 años sin nuevos impuestos a capitales chilenos (art. 4).',
      'Tratado secreto de Alianza Defensiva Perú–Bolivia firmado el 6-feb-1873: al negarse Perú a declararse neutral, Chile declara la guerra a ambos el 5-abr-1879.',
      'El salitre de Tarapacá y Antofagasta —fertilizante y explosivo estratégico— era explotado con capital chileno y británico (Casa Gibbs).',
      'Bolivia declara la guerra el 1-mar-1879; Perú declara el casus foederis el 6-abr-1879.',
    ],
    historicalOutcome:
      'Un pleito aduanero por el salitre se convierte en guerra continental. Chile ocupa el Litoral boliviano hasta el paralelo 23°S y bloquea Iquique desde el 5 de abril.',
  },
  {
    id: 'iquique',
    dateLabel: '21 de mayo de 1879',
    title: 'Combate Naval de Iquique',
    place: 'Rada de Iquique · Océano Pacífico',
    summary:
      'La vieja corbeta de madera Esmeralda sostiene el bloqueo de Iquique junto a la Covadonga. Al amanecer aparecen el monitor Huáscar y el blindado Independencia. Dos calderas de la Esmeralda estallan al maniobrar y su andar cae a 2 nudos. Tras cuatro horas de cañoneo y tres espolonazos del Huáscar, Arturo Prat muere abordando el monitor y la corbeta se hunde a las 12:10 con la bandera izada. Miguel Grau rescata a 57 náufragos y devuelve la espada de Prat a su viuda.',
    commanders: [
      { label: 'Chile', detail: 'Capitán de Fragata Arturo Prat Chacón (Esmeralda) · Tte. 1.º Carlos Condell (Covadonga)' },
      { label: 'Perú', detail: 'Capitán de Navío Miguel Grau Seminario (Huáscar) · Cap. José Manuel Moore (Independencia)' },
    ],
    keyFacts: [
      'Esmeralda: madera, 850 t, 12 cañones lisos de 40 lb — ineficaces contra el blindaje del Huáscar (114 mm en la cintura, torre Coles de 140 mm).',
      'Primer espolonazo (~11:30): Prat salta al Huáscar con el sargento Aldea y muere sobre su cubierta; ultimó él mismo al Tte. 2.º Jorge Velarde, única baja peruana del combate.',
      'Segundo espolonazo: aborda el Tte. Ignacio Serrano con 12 marineros. La Esmeralda se hunde a las 12:10 tras el tercer impacto.',
      'Bajas: ~143 muertos chilenos de ~201 embarcados; 57 rescatados por los botes del Huáscar. Perú: 1 muerto y 7 heridos.',
      'El mismo día, la Covadonga escapa en Punta Gruesa y la Independencia queda averiada: el 23 de mayo embarranca y se pierde en Punta Angamos.',
    ],
    historicalOutcome:
      'Victoria táctica peruana (se levanta el bloqueo), pero victoria pírrica: Perú acaba de perder la mitad de su poder naval ofensivo. En Chile, la muerte de Prat convierte una guerra poco comprendida en causa nacional.',
    playableBattle: 'iquique',
    quote: {
      speaker: 'TRADICIÓN · CAP. ARTURO PRAT',
      text: '«Muchachos, la contienda es desigual, pero ánimo y valor. Nunca se ha arriado nuestra bandera ante el enemigo.»',
    },
  },
  {
    id: 'correrias',
    dateLabel: 'Mayo — setiembre de 1879',
    title: 'Las correrías del Huáscar',
    place: 'Pacífico sur · Puertos chilenos y convoyes a Arica',
    summary:
      'Solo contra la escuadra chilena, el Huáscar de Grau rompe repetidamente el bloqueo, escolta convoyes hacia Arica e Iquique, captura veleros costeros y bombardea puertos chilenos. Sus salidas obligan a Chile a mantener patrullas permanentes con sus dos blindados modernos y demoran unos seis meses el comienzo de los desembarcos militares.',
    commanders: [
      { label: 'Perú', detail: 'Miguel Grau Seminario, jefe naval peruano en campaña' },
      { label: 'Chile', detail: 'Contralmirante Galvarino Riveros, comandante en jefe de la escuadra' },
    ],
    keyFacts: [
      '23-may-1879: la Independencia se pierde en Punta Angamos tras perseguir a la Covadonga, dos días después de Iquique.',
      'El Huáscar no disponía de proyectiles Palliser antiblindaje: disparaba granadas ordinarias de 300 lb, letales contra madera pero ineficaces contra las casamatas de 9" chilenas.',
      'La corbeta peruana Unión, la más rápida del teatro (~13 nudos), se convierte en el único buque mayor capaz de eludir a la escuadra.',
    ],
    historicalOutcome:
      'Un solo monitor retrasa la invasión chilena de Tarapacá medio año. Chile concentra por fin dos divisiones para cerrarle el paso frente a Punta Angamos.',
  },
  {
    id: 'angamos',
    dateLabel: '8 de octubre de 1879',
    title: 'Combate Naval de Angamos',
    place: 'Punta Angamos · Antofagasta',
    summary:
      'La división de Latorre (Cochrane, O’Higgins, Loa) cierra el paso al norte y la de Riveros (Blanco Encalada, Covadonga, Matías Cousiño) corta la retirada al sur. A las 10:00 una granada del Cochrane mata a Grau en la torre de mando. Muerto también su segundo Aguirre, el teniente Pedro Gárezon —con el buque ingobernable e incendiado— ordena abrir las válvulas de fondo antes que rendirlo: a las 11:10 los marinos chilenos lo abordan y lo capturan.',
    commanders: [
      { label: 'Chile', detail: 'Galvarino Riveros (jefe de escuadra) · Juan José Latorre (Cochrane, líder de la persecución)' },
      { label: 'Perú', detail: 'Miguel Grau Seminario (†10:00) · Elías Aguirre (†) · Pedro Gárezon (asume a las 10:48)' },
    ],
    keyFacts: [
      'El Cochrane disparó 45 granadas Palliser de 250 lb y el Blanco Encalada 31: perforaron la torre de mando y la torre Coles del Huáscar.',
      'El Huáscar respondió con 40 granadas ordinarias de 300 lb; recibió 24 impactos (16 Palliser), perdió el gobierno tres veces y un cañón quedó desmontado.',
      'Bajas: Huáscar, 33 muertos en el combate y 8 más después, 27 heridos y 144 prisioneros ilesos (dotación total: 204). Chile: 10 heridos, 1 muerto después.',
      'La Unión escapó al norte por su velocidad y fondeó en Arica la madrugada del 9 de octubre.',
    ],
    historicalOutcome:
      'El Huáscar, remolcado a Talcahuano y reparado, sirve en la Armada de Chile desde febrero de 1880. Perú pierde su último buque capital y Chile gana el dominio del mar para el resto de la guerra.',
    playableBattle: 'angamos',
  },
  {
    id: 'tarapaca',
    dateLabel: 'Noviembre de 1879',
    title: 'La campaña de Tarapacá',
    place: 'Pisagua · San Francisco · Tarapacá',
    summary:
      'Con el mar asegurado, Chile desembarca en Pisagua (2-nov) y avanza sobre la provincia salitrera. En San Francisco (19-nov) la retirada prematura de Daza con la caballería boliviana regala la victoria a Baquedano. En Tarapacá (27-nov) Cáceres destruye la columna del coronel Eleuterio Ramírez —que muere en el combate—, pero los aliados, sin agua ni municiones, evacúan la provincia en los días siguientes.',
    commanders: [
      { label: 'Chile', detail: 'Gral. Manuel Baquedano · Crnel. Eleuterio Ramírez († en Tarapacá)' },
      { label: 'Aliados', detail: 'Gral. Juan Buendía (Perú) · Hilarión Daza (Bolivia) · Crnel. Andrés A. Cáceres' },
    ],
    keyFacts: [
      'San Francisco/Dolores (19-nov): Chile ~1.650–2.450 hombres contra ~5.300–5.900 aliados; victoria chilena por la dispersión y retirada aliada.',
      'Tarapacá (27-nov): Perú ~3.000–3.500 contra Chile ~2.000–2.500. Bajas chilenas ~500–550, peruanas ~700–900 (rangos de fuentes).',
      'Daza es depuesto en Bolivia el 28-dic-1879; Piérola se proclama Jefe Supremo del Perú.',
    ],
    historicalOutcome:
      'Tarapacá —el corazón salitrero peruano— queda en manos chilenas. Chile privatiza las oficinas que Perú había nacionalizado y cobra desde 1879 el impuesto de exportación sobre el nitrato.',
  },
  {
    id: 'tacna',
    dateLabel: 'Marzo — 26 de mayo de 1880',
    title: 'Tacna y el Alto de la Alianza',
    place: 'Los Ángeles (Moquegua) · Tacna',
    summary:
      'Baquedano concentra unos 12.000–13.000 hombres para aplastar al ejército aliado del sur en el Alto de la Alianza, frente a Tacna. La batalla del 26 de mayo destruye como fuerza organizada al ejército de Montero y Campero: muere en el campo el coronel Gregorio Albarracín y Bolivia deja de participar en la guerra de campaña.',
    commanders: [
      { label: 'Chile', detail: 'Gral. Manuel Baquedano, comandante en jefe del Ejército del Norte' },
      { label: 'Aliados', detail: 'Gral. Lizardo Montero (Perú) · Gral. Narciso Campero (Bolivia)' },
    ],
    keyFacts: [
      'Los Ángeles (22-mar-1880): acción de fijación chilena que permite preparar el ataque concentrado de mayo.',
      'Tacna (26-may): ~12.000–14.000 por bando. Bajas [R]: Chile 1.200–1.700; aliados 2.900–4.100 entre muertos, heridos y prisioneros.',
      'El objetivo siguiente es Arica: puerto de rada profunda, con ferrocarril a Tacna y abastecimiento de los valles de Azapa y Lluta.',
    ],
    historicalOutcome:
      'El sur peruano queda abierto. Los restos peruanos se refugian en Arica al mando de Bolognesi; el ejército boliviano se retira desorganizado al altiplano.',
  },
  {
    id: 'arica',
    dateLabel: '7 de junio de 1880 · 05:30 hrs',
    title: 'Asalto y Toma del Morro de Arica',
    place: 'Morro de Arica · Camanchaca del alba',
    summary:
      'Tras rechazar la intimación de rendición («Tengo deberes sagrados que cumplir y los cumpliré hasta quemar el último cartucho»), la guarnición de Bolognesi espera el ataque. Las columnas de Lagos avanzan de noche en silencio: el 3.º de Línea contra Ciudadela, el 4.º contra el Fuerte del Este, el Lautaro contra los fuertes del norte. A las 07:00 cae Morro Gordo y comienza la fase final: en 55 minutos el 4.º corona la cima (muere su comandante San Martín), iza la bandera chilena y el monitor Manco Cápac se echa a pique.',
    commanders: [
      { label: 'Chile', detail: 'Gral. Manuel Baquedano (plan) · Crnel. Pedro Lagos (asalto) · Tte. Crnel. Juan José San Martín († en la cima)' },
      { label: 'Perú', detail: 'Crnel. Francisco Bolognesi († en la cima) · Crnel. Alfonso Ugarte · Cap. de Navío Juan Guillermo Moore (†)' },
    ],
    keyFacts: [
      'La defensa miraba al norte y había minado los accesos con cargas eléctricas (planos capturados con el ingeniero Elmore el 2-jun); en la cima, el mecanismo de Bolognesi falló.',
      'Los peruanos combatieron casi en su totalidad con Chassepot de cartucho de papel —que se trababa tras 50–100 tiros— salvo el Artesanos de Tacna (Peabody-Martini) y el Granaderos de Tacna (Remington).',
      'Chile capturó 1.200 fusiles y 13 cañones, entre ellos un Vavasseur de 250 lb y dos Parrott de 100 lb. El Buin, de reserva, no llegó a participar en la cima.',
      'Bajas (Sater): Chile 120 muertos y 354 heridos; Perú 700–900 muertos, ~354 heridos y 1.300 prisioneros.',
      'El cabo peruano Alfredo Maldonado, de 16 años, hizo volar la santabárbara de Ciudadela ya tomada, matando a defensores heridos y a varios asaltantes.',
    ],
    historicalOutcome:
      'Arica cae y con ella la base naval más austral del Perú. Queda abierto el camino para reunir en el puerto al ejército expedicionario que marchará sobre Lima.',
    playableBattle: 'arica',
    quote: {
      speaker: 'CRNEL. FRANCISCO BOLOGNESI · 5-JUN-1880',
      text: '«Tengo deberes sagrados que cumplir y los cumpliré hasta quemar el último cartucho.»',
    },
  },
  {
    id: 'lima',
    dateLabel: 'Enero de 1881',
    title: 'Chorrillos, Miraflores y la ocupación de Lima',
    place: 'Chorrillos · Morro Solar · Miraflores · Lima',
    summary:
      'Piérola concentra la defensa de Lima en dos líneas fortificadas. El 13 de enero Baquedano rompe la primera en Chorrillos y el Morro Solar; el 15 ataca la segunda en Miraflores, al mando directo de Cáceres. El 17 las tropas chilenas entran en la capital sin que Piérola intente defenderla calle por calle. Comienza una ocupación de más de dos años, con contribuciones de guerra, la epidemia de fiebre amarilla del verano de 1881 y el gobierno civil de García Calderón, depuesto y deportado por Lynch.',
    commanders: [
      { label: 'Chile', detail: 'Baquedano · Patricio Lynch (ocupación) · Pedro Lagos · Emilio Sotomayor' },
      { label: 'Perú', detail: 'Nicolás de Piérola (jefe político-militar) · Cáceres · Miguel Iglesias (Morro Solar)' },
    ],
    keyFacts: [
      'Chorrillos reunió a unos 45.000 combatientes y Miraflores a unos 25.000: dos de las mayores batallas sudamericanas del siglo XIX.',
      'Bajas combinadas [R]: entre 11.000 y 14.500 muertos y unos 10.144 heridos entre ambos bandos en las dos batallas.',
      'El saqueo e incendio de Chorrillos la noche del 13-ene sigue siendo un episodio disputado por la historiografía.',
      'La Conferencia de Arica (27-jul-1880, a bordo del USS Lackawanna) había fracasado: Chile exigía Tarapacá e indemnización; Perú y Bolivia no aceptaban.',
    ],
    historicalOutcome:
      'La capital cae, pero la guerra no termina: Cáceres rehúsa rendirse y desplaza la resistencia a la cordillera central y del norte.',
  },
  {
    id: 'sierra',
    dateLabel: '1881 — 10 de julio de 1883',
    title: 'La guerra de la Sierra y Huamachuco',
    place: 'Junín · Ayacucho · Cajamarca · Huamachuco',
    summary:
      'Cáceres reorganiza un ejército andino apoyado por montoneras campesinas. Vence en Pucará (5-feb-1882) y elude a las expediciones chilenas de «escarmiento», que queman pueblos y provocan la sublevación general del campo. La expedición de Arriagada se retira en 1882 con 732 bajas sin un solo muerto en combate: la altura y la enfermedad mataban más que las balas. El coronel Gorostiaga lo derrota por fin en Huamachuco.',
    commanders: [
      { label: 'Perú', detail: 'Gral. Andrés Avelino Cáceres, jefe político-militar del centro' },
      { label: 'Chile', detail: 'Patricio Lynch · Ambrosio Letelier (expedición de 1881, relevado por sus tropelías) · Crnel. Alejandro Gorostiaga' },
    ],
    keyFacts: [
      'Concepción (9–10-jul-1882): regulares y montoneros aniquilan la guarnición chilena; la fuerza expedicionaria chilena se retira con 534 bajas (277 por enfermedad).',
      'Huamachuco (10-jul-1883): Chile ~1.250–1.736 hombres contra ~1.800–3.000 de Cáceres. Bajas [R]: Chile ~130–140; Perú ~800–1.000.',
      'Cáceres, herido, se evade, pero su ejército organizado queda destruido. Arequipa capitula sin resistencia el 29-oct-1883.',
    ],
    historicalOutcome:
      'Sin ejército en campaña, el gobierno de Miguel Iglesias negocia la paz. Cáceres aceptará Ancón en 1884 como «hecho consumado» y volverá a la política: presidirá el Perú en 1886–1890.',
  },
  {
    id: 'ancon',
    dateLabel: '1883 — 1929',
    title: 'Ancón, la tregua y un siglo de disputas',
    place: 'Lima · Valparaíso · Santiago · La Concordia',
    summary:
      'El Tratado de Ancón (20-oct-1883) cede Tarapacá a perpetuidad y deja Tacna y Arica bajo administración chilena por diez años, al cabo de los cuales un plebiscito decidiría su soberanía. El plebiscito nunca se celebró. Bolivia aceptó la pérdida de su Litoral en la Tregua de Valparaíso (1884) y lo reconoció jurídicamente en 1904, a cambio del ferrocarril Arica–La Paz y libre tránsito. Recién en 1929 el Tratado de Lima entregó Tacna al Perú y dejó Arica en Chile.',
    commanders: [
      { label: 'Chile', detail: 'Jovino Novoa Vidal (negociador en Ancón) · Domingo Santa María (ratifica y firma la tregua)' },
      { label: 'Perú', detail: 'José Antonio de Lavalle (negociador) · Miguel Iglesias (firma)' },
      { label: 'Bolivia', detail: 'Narciso Campero (Tregua de 1884) · Severo Fernández (Tratado de 1904)' },
    ],
    keyFacts: [
      'El salitre capturado financió entre el 40% y más del 50% de los ingresos fiscales chilenos entre 1890 y 1914; la propiedad pasó masivamente a capital británico (John Thomas North).',
      'Perú, que ya había suspendido pagos en 1876, firmó en 1889 el Contrato Grace: sus ferrocarriles estatales pasaron a la Peruvian Corporation por 66 años.',
      'Las bajas militares totales se estiman [R] en 6.000–8.500 chilenos, 10.000–17.000 peruanos y 1.000–2.200 bolivianos, incluyendo la enfermedad.',
      'Memoria viva: el 21 de mayo es feriado naval en Chile (Prat); Grau es héroe naval del Perú (8-oct); Bolognesi marca el 7 de junio peruano; Bolivia reivindica su salida al mar cada 23 de marzo.'
    ],
    historicalOutcome:
      'Chile se extendió unos 1.000 km hacia el norte y se convirtió en potencia salitrera; Perú reconstruyó su Estado entre la deuda y la reconstrucción nacional; Bolivia quedó mediterránea, con una reclamación marítima que dura hasta hoy.',
  },
];

export interface CampaignProgress {
  visited: string[];
  completedBattles: Partial<Record<BattleId, Faction[]>>;
}

const STORAGE_KEY = 'gp_campaign_progress_v1';

export function loadCampaignProgress(): CampaignProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CampaignProgress;
      if (parsed && Array.isArray(parsed.visited) && parsed.completedBattles) return parsed;
    }
  } catch {
    // almacenamiento no disponible: progreso solo en memoria
  }
  return { visited: [], completedBattles: {} };
}

export function saveCampaignProgress(progress: CampaignProgress): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function markChapterVisited(id: string): CampaignProgress {
  const progress = loadCampaignProgress();
  if (!progress.visited.includes(id)) {
    progress.visited.push(id);
    saveCampaignProgress(progress);
  }
  return progress;
}

export function markBattleCompleted(battle: BattleId, faction: Faction): CampaignProgress & { saved: boolean } {
  const progress = loadCampaignProgress();
  const done = progress.completedBattles[battle] ?? [];
  if (!done.includes(faction)) done.push(faction);
  progress.completedBattles[battle] = done;
  const chapter = CAMPAIGN_CHAPTERS.find((c) => c.playableBattle === battle);
  if (chapter && !progress.visited.includes(chapter.id)) progress.visited.push(chapter.id);
  const saved = saveCampaignProgress(progress);
  return { ...progress, saved };
}

export function campaignCompletion(): { visited: number; total: number; playableDone: number; playableTotal: number } {
  const progress = loadCampaignProgress();
  const playable = CAMPAIGN_CHAPTERS.filter((c) => c.playableBattle);
  return {
    visited: progress.visited.length,
    total: CAMPAIGN_CHAPTERS.length,
    playableDone: playable.filter((c) => c.playableBattle && (progress.completedBattles[c.playableBattle]?.length ?? 0) > 0).length,
    playableTotal: playable.length,
  };
}
