import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type AppLocale = 'en' | 'fr' | 'es' | 'pt' | 'sw' | 'hi';

export interface LocaleOption {
  code: AppLocale;
  nativeLabel: string;
  englishLabel: string;
  corridorHint: string;
}

export const SUPPORTED_LOCALES: readonly LocaleOption[] = [
  { code: 'en', nativeLabel: 'English', englishLabel: 'English', corridorHint: 'Global / US / Ghana / Kenya' },
  { code: 'fr', nativeLabel: 'Français', englishLabel: 'French', corridorHint: 'West Africa / Europe' },
  { code: 'es', nativeLabel: 'Español', englishLabel: 'Spanish', corridorHint: 'Spain / LatAm' },
  { code: 'pt', nativeLabel: 'Português', englishLabel: 'Portuguese', corridorHint: 'Brazil / Lusophone' },
  { code: 'sw', nativeLabel: 'Kiswahili', englishLabel: 'Swahili', corridorHint: 'East Africa' },
  { code: 'hi', nativeLabel: 'हिन्दी', englishLabel: 'Hindi', corridorHint: 'India / South Asia' },
] as const;

const LOCALE_STORAGE_KEY = 'agripi_locale_v1';

const en = {
  // Navigation & Header
  'nav.market': 'Market',
  'nav.partners': 'Partners',
  'nav.orders': 'Orders',
  'nav.alerts': 'Alerts',
  'nav.accounts': 'Accounts',
  'nav.verify': 'Verify',
  'nav.tools': 'Tools',
  'nav.scanQr': 'Scan QR',
  'nav.signIn': 'Sign In',
  'nav.signOut': 'Sign Out',
  'nav.quickActions': 'Quick Actions',
  'nav.orderManifest': 'Order Manifest',
  'nav.publishListing': 'Publish Listing',
  'nav.myListings': 'My Listings',
  'nav.scanOrderQr': 'Scan Order QR',
  'nav.accountLocator': 'Account & Locator',
  'nav.signInRegister': 'Sign In / Register',
  'nav.kycVerification': 'KYC Verification',
  'nav.adminSignIn': 'Administrator Sign In',
  'nav.policiesSupport': 'Policies & Support',
  'nav.piNetwork': 'Pi Network',
  'nav.sandbox': 'Sandbox',
  'nav.mainnet': 'Mainnet',
  'nav.language': 'Language',
  'nav.installApp': 'Install App',
  'nav.installIos': 'Install on iPhone',

  // Hero & Discovery
  'hero.eyebrow': '{network} Agricultural Exchange · Direct Supply',
  'hero.title': 'Direct harvest contracts settled cleanly on Pi Network',
  'hero.subtitle':
    'Connect verified farms with wholesale buyers and regional distributors. Lock bulk pricing, track cold-chain delivery, and release escrow in Pi.',
  'hero.browseLots': 'Browse Lots',
  'hero.statVolume': 'Active Harvest Volume',
  'hero.statNetwork': 'Global Network',
  'hero.statPartners': '{count} Partners',
  'hero.statRail': 'Settlement Rail',
  'hero.statMargin': 'Direct Trade Margin',
  'hero.statMarginVal': '0% Broker Fee',
  'hero.volumeShort': 'Volume:',
  'hero.networkShort': 'Network:',
  'hero.modeShort': 'Network Mode:',
  'hero.accountProfile': 'Account & Role Profile',

  // Marketplace
  'market.eyebrow': 'Foods · Finished Products · Farm Inputs',
  'market.title': 'Wholesale Marketplace',
  'market.allLots': 'All Lots',
  'market.searchPlaceholder': 'Search crop, farm, or region...',
  'market.allRegions': 'All Regions',
  'market.allSections': 'All Sections',
  'market.sortLatest': 'Newest Lots',
  'market.sortPriceAsc': 'Price: Low to High',
  'market.sortPriceDesc': 'Price: High to Low',
  'market.sortQtyDesc': 'Volume: Highest',

  // Role labels
  'role.farmer': 'Farmer',
  'role.trader': 'Trader',
  'role.distributor': 'Distributor',
  'role.consumer': 'Consumer',

  // Offline & Sync Queue
  'offline.bannerOffline': 'Offline Mode — Field QR scans & POD files queue locally and sync automatically online.',
  'offline.bannerPending': '{count} field sync item(s) waiting for upload.',
  'offline.bannerSyncing': 'Syncing {count} queued field record(s)...',
  'offline.syncNow': 'Sync Now',
  'offline.queueTitle': 'Offline Field Sync Queue',
  'offline.queueSubtitle': 'QR delivery scans, cargo photos, and signatures captured in low-connectivity zones.',
  'offline.emptyQueue': 'All field deliveries and POD media are synced.',
  'offline.statusQueued': 'Queued offline',
  'offline.statusSyncing': 'Syncing...',
  'offline.statusFailed': 'Needs attention',
  'offline.retry': 'Retry',
  'offline.remove': 'Remove',
  'offline.clearFailed': 'Clear Failed',
  'offline.signInToSync': 'Sign in to sync queued deliveries',
  'offline.queuedDeliveryToast':
    'Saved offline for auto-sync ({orderNumber}). It will upload and confirm automatically once connection returns.',
  'offline.syncedDeliveryToast':
    'Synced {count} offline field delivery record(s) to the ledger.',
  'offline.photosQueued': '{count} photo(s) queued offline',
  'offline.signatureQueued': 'Signature queued offline for sync',

  // Delivery Confirmation & POD
  'pod.modalHeader': 'Order Waybill QR & Proof of Delivery',
  'pod.releaseCodeLabel': 'Delivery Release Code',
  'pod.releaseCodePlaceholder': 'Enter 6-char code from Order QR',
  'pod.arrivalPhotosLabel': 'Arrival Cargo Photos (Optional POD)',
  'pod.arrivalPhotosHelp': 'Attach arrival seal, unloaded crates, or weighbridge scale photos (max 3).',
  'pod.signatureTitle': 'Receiver / Distributor Signature (POD)',
  'pod.signerPlaceholder': 'Signer full name',
  'pod.sigAttached': 'Signature attached for release',
  'pod.sigQueuedOffline': 'Signature saved offline — will upload on reconnect',
  'pod.sigHintReady': 'Tap "Attach Signature" before confirming',
  'pod.sigHintEmpty': 'Sign inside box using finger or mouse',
  'pod.clear': 'Clear',
  'pod.attachSignature': 'Attach Signature',
  'pod.attached': 'Attached',
  'pod.confirmReleaseBtn': 'Confirm Delivery & Release Pi (A2U)',
  'pod.queueOfflineBtn': 'Queue Delivery & POD Offline',
  'pod.queuedTitle': 'Saved Offline for Auto-Sync',
  'pod.queuedBody':
    'Your QR release code, cargo photos, and signature are stored safely on this device and will sync automatically when signal returns.',
  'pod.addFile': 'Add File',
  'pod.uploading': 'Verifying & uploading file...',

  // Footer & Common
  'footer.tagline': 'Wholesale Agricultural Exchange on Pi Mainnet',
  'footer.support': 'Support: {email}',
  'footer.adminQueue': 'Admin Queue',
  'footer.stats': '{lots} active lots · {partners} partners',
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.dismiss': 'Dismiss',
};

type TranslationKey = keyof typeof en;
type TranslationTable = Record<TranslationKey, string>;

const fr: TranslationTable = {
  'nav.market': 'Marché',
  'nav.partners': 'Partenaires',
  'nav.orders': 'Commandes',
  'nav.alerts': 'Alertes',
  'nav.accounts': 'Comptes',
  'nav.verify': 'Vérifier',
  'nav.tools': 'Outils',
  'nav.scanQr': 'Scanner QR',
  'nav.signIn': 'Connexion',
  'nav.signOut': 'Déconnexion',
  'nav.quickActions': 'Actions rapides',
  'nav.orderManifest': 'Manifeste',
  'nav.publishListing': 'Publier un lot',
  'nav.myListings': 'Mes lots',
  'nav.scanOrderQr': 'Scanner QR commande',
  'nav.accountLocator': 'Compte & Localisateur',
  'nav.signInRegister': 'Connexion / Inscription',
  'nav.kycVerification': 'Vérification KYC',
  'nav.adminSignIn': 'Connexion Admin',
  'nav.policiesSupport': 'Politiques & Support',
  'nav.piNetwork': 'Réseau Pi',
  'nav.sandbox': 'Sandbox',
  'nav.mainnet': 'Mainnet',
  'nav.language': 'Langue',
  'nav.installApp': "Installer l'app",
  'nav.installIos': 'Installer sur iPhone',

  'hero.eyebrow': 'Bourse Agricole {network} · Approvisionnement Direct',
  'hero.title': 'Contrats de récolte directs réglés sur Pi Network',
  'hero.subtitle':
    'Connectez fermes vérifiées, acheteurs en gros et distributeurs régionaux. Fixez vos prix, suivez la chaîne du froid et libérez le séquestre en Pi.',
  'hero.browseLots': 'Parcourir les lots',
  'hero.statVolume': 'Volume actif de récolte',
  'hero.statNetwork': 'Réseau mondial',
  'hero.statPartners': '{count} Partenaires',
  'hero.statRail': 'Canal de règlement',
  'hero.statMargin': 'Marge directe',
  'hero.statMarginVal': '0% Commission courtier',
  'hero.volumeShort': 'Volume :',
  'hero.networkShort': 'Réseau :',
  'hero.modeShort': 'Mode réseau :',
  'hero.accountProfile': 'Compte & Profil',

  'market.eyebrow': 'Aliments · Produits finis · Intrants agricoles',
  'market.title': 'Marché de gros',
  'market.allLots': 'Tous les lots',
  'market.searchPlaceholder': 'Rechercher culture, ferme ou région...',
  'market.allRegions': 'Toutes les régions',
  'market.allSections': 'Toutes les sections',
  'market.sortLatest': 'Plus récents',
  'market.sortPriceAsc': 'Prix croissant',
  'market.sortPriceDesc': 'Prix décroissant',
  'market.sortQtyDesc': 'Volume décroissant',

  'role.farmer': 'Producteur',
  'role.trader': 'Négociant',
  'role.distributor': 'Distributeur',
  'role.consumer': 'Consommateur',

  'offline.bannerOffline':
    'Mode hors ligne — Les scans QR et preuves POD sont enregistrés localement et synchronisés dès le retour du réseau.',
  'offline.bannerPending': '{count} élément(s) en attente de synchronisation.',
  'offline.bannerSyncing': 'Synchronisation de {count} enregistrement(s)...',
  'offline.syncNow': 'Synchroniser',
  'offline.queueTitle': "File d'attente hors ligne",
  'offline.queueSubtitle': 'Scans QR, photos et signatures capturés en zone rurale à faible couverture.',
  'offline.emptyQueue': 'Toutes les livraisons et preuves POD sont synchronisées.',
  'offline.statusQueued': 'En file hors ligne',
  'offline.statusSyncing': 'Synchronisation...',
  'offline.statusFailed': 'À vérifier',
  'offline.retry': 'Réessayer',
  'offline.remove': 'Supprimer',
  'offline.clearFailed': 'Effacer échecs',
  'offline.signInToSync': 'Connectez-vous pour synchroniser',
  'offline.queuedDeliveryToast':
    'Enregistré hors ligne ({orderNumber}). La confirmation partira automatiquement dès le retour du signal.',
  'offline.syncedDeliveryToast': '{count} livraison(s) hors ligne synchronisée(s).',
  'offline.photosQueued': '{count} photo(s) en file hors ligne',
  'offline.signatureQueued': 'Signature mise en file hors ligne',

  'pod.modalHeader': 'QR Bordereau & Preuve de Livraison (POD)',
  'pod.releaseCodeLabel': 'Code de déblocage livraison',
  'pod.releaseCodePlaceholder': 'Code à 6 caractères du QR',
  'pod.arrivalPhotosLabel': "Photos d'arrivée cargaison (POD optionnel)",
  'pod.arrivalPhotosHelp': 'Joignez scellés, caisses déchargées ou ticket de pesée (max 3).',
  'pod.signatureTitle': 'Signature du destinataire / distributeur (POD)',
  'pod.signerPlaceholder': 'Nom complet du signataire',
  'pod.sigAttached': 'Signature jointe',
  'pod.sigQueuedOffline': 'Signature enregistrée hors ligne — envoi à la reconnexion',
  'pod.sigHintReady': 'Appuyez sur « Joindre signature » avant confirmation',
  'pod.sigHintEmpty': 'Signez dans le cadre au doigt ou à la souris',
  'pod.clear': 'Effacer',
  'pod.attachSignature': 'Joindre signature',
  'pod.attached': 'Jointe',
  'pod.confirmReleaseBtn': 'Confirmer la livraison & libérer Pi (A2U)',
  'pod.queueOfflineBtn': 'Mettre en file hors ligne',
  'pod.queuedTitle': 'Enregistré hors ligne pour synchro auto',
  'pod.queuedBody':
    'Le code QR, les photos et la signature sont conservés sur cet appareil et seront transmis automatiquement dès la reconnexion.',
  'pod.addFile': 'Ajouter',
  'pod.uploading': 'Vérification et envoi...',

  'footer.tagline': 'Bourse agricole de gros sur Pi Mainnet',
  'footer.support': 'Support : {email}',
  'footer.adminQueue': 'File Admin',
  'footer.stats': '{lots} lots actifs · {partners} partenaires',
  'common.close': 'Fermer',
  'common.cancel': 'Annuler',
  'common.dismiss': 'Fermer',
};

const es: TranslationTable = {
  'nav.market': 'Mercado',
  'nav.partners': 'Socios',
  'nav.orders': 'Pedidos',
  'nav.alerts': 'Alertas',
  'nav.accounts': 'Cuentas',
  'nav.verify': 'Verificar',
  'nav.tools': 'Herramientas',
  'nav.scanQr': 'Escanear QR',
  'nav.signIn': 'Entrar',
  'nav.signOut': 'Salir',
  'nav.quickActions': 'Acciones rápidas',
  'nav.orderManifest': 'Manifiesto',
  'nav.publishListing': 'Publicar lote',
  'nav.myListings': 'Mis lotes',
  'nav.scanOrderQr': 'Escanear QR pedido',
  'nav.accountLocator': 'Cuenta y Ubicación',
  'nav.signInRegister': 'Entrar / Registrarse',
  'nav.kycVerification': 'Verificación KYC',
  'nav.adminSignIn': 'Acceso Admin',
  'nav.policiesSupport': 'Políticas y Soporte',
  'nav.piNetwork': 'Red Pi',
  'nav.sandbox': 'Sandbox',
  'nav.mainnet': 'Mainnet',
  'nav.language': 'Idioma',
  'nav.installApp': 'Instalar app',
  'nav.installIos': 'Instalar en iPhone',

  'hero.eyebrow': 'Bolsa Agrícola {network} · Suministro Directo',
  'hero.title': 'Contratos de cosecha directos liquidados en Pi Network',
  'hero.subtitle':
    'Conecta fincas verificadas con compradores mayoristas y distribuidores. Fija precios por volumen, rastrea cadena de frío y libera el depósito en Pi.',
  'hero.browseLots': 'Ver lotes',
  'hero.statVolume': 'Volumen activo de cosecha',
  'hero.statNetwork': 'Red global',
  'hero.statPartners': '{count} Socios',
  'hero.statRail': 'Vía de liquidación',
  'hero.statMargin': 'Margen directo',
  'hero.statMarginVal': '0% Comisión corredor',
  'hero.volumeShort': 'Volumen:',
  'hero.networkShort': 'Red:',
  'hero.modeShort': 'Modo de red:',
  'hero.accountProfile': 'Cuenta y Perfil',

  'market.eyebrow': 'Alimentos · Productos terminados · Insumos agrícolas',
  'market.title': 'Mercado mayorista',
  'market.allLots': 'Todos los lotes',
  'market.searchPlaceholder': 'Buscar cultivo, finca o región...',
  'market.allRegions': 'Todas las regiones',
  'market.allSections': 'Todas las secciones',
  'market.sortLatest': 'Más recientes',
  'market.sortPriceAsc': 'Precio: menor a mayor',
  'market.sortPriceDesc': 'Precio: mayor a menor',
  'market.sortQtyDesc': 'Mayor volumen',

  'role.farmer': 'Productor',
  'role.trader': 'Comerciante',
  'role.distributor': 'Distribuidor',
  'role.consumer': 'Consumidor',

  'offline.bannerOffline':
    'Modo sin conexión — Los escaneos QR y archivos POD se guardan localmente y se sincronizan al recuperar señal.',
  'offline.bannerPending': '{count} elemento(s) pendiente(s) de sincronizar.',
  'offline.bannerSyncing': 'Sincronizando {count} registro(s)...',
  'offline.syncNow': 'Sincronizar',
  'offline.queueTitle': 'Cola de sincronización sin conexión',
  'offline.queueSubtitle': 'Escaneos QR, fotos y firmas capturadas en zonas rurales sin cobertura.',
  'offline.emptyQueue': 'Todas las entregas y pruebas POD están sincronizadas.',
  'offline.statusQueued': 'En cola local',
  'offline.statusSyncing': 'Sincronizando...',
  'offline.statusFailed': 'Requiere atención',
  'offline.retry': 'Reintentar',
  'offline.remove': 'Quitar',
  'offline.clearFailed': 'Limpiar fallidos',
  'offline.signInToSync': 'Inicia sesión para sincronizar',
  'offline.queuedDeliveryToast':
    'Guardado sin conexión ({orderNumber}). Se enviará y confirmará automáticamente al reconectar.',
  'offline.syncedDeliveryToast': '{count} entrega(s) sincronizada(s) correctamente.',
  'offline.photosQueued': '{count} foto(s) en cola local',
  'offline.signatureQueued': 'Firma guardada en cola local',

  'pod.modalHeader': 'QR de Guía y Prueba de Entrega (POD)',
  'pod.releaseCodeLabel': 'Código de liberación',
  'pod.releaseCodePlaceholder': 'Código de 6 caracteres del QR',
  'pod.arrivalPhotosLabel': 'Fotos de llegada (POD opcional)',
  'pod.arrivalPhotosHelp': 'Adjunta precintos, cajas descargadas o báscula (máx. 3).',
  'pod.signatureTitle': 'Firma de receptor / distribuidor (POD)',
  'pod.signerPlaceholder': 'Nombre completo del firmante',
  'pod.sigAttached': 'Firma adjuntada',
  'pod.sigQueuedOffline': 'Firma guardada sin conexión — se subirá al reconectar',
  'pod.sigHintReady': 'Pulsa "Adjuntar firma" antes de confirmar',
  'pod.sigHintEmpty': 'Firma dentro del recuadro con dedo o ratón',
  'pod.clear': 'Borrar',
  'pod.attachSignature': 'Adjuntar firma',
  'pod.attached': 'Adjuntada',
  'pod.confirmReleaseBtn': 'Confirmar entrega y liberar Pi (A2U)',
  'pod.queueOfflineBtn': 'Guardar entrega sin conexión',
  'pod.queuedTitle': 'Guardado para sincronización automática',
  'pod.queuedBody':
    'El código QR, las fotos y la firma están seguros en este dispositivo y se enviarán automáticamente al volver la señal.',
  'pod.addFile': 'Añadir archivo',
  'pod.uploading': 'Verificando y subiendo...',

  'footer.tagline': 'Bolsa agrícola mayorista en Pi Mainnet',
  'footer.support': 'Soporte: {email}',
  'footer.adminQueue': 'Cola Admin',
  'footer.stats': '{lots} lotes activos · {partners} socios',
  'common.close': 'Cerrar',
  'common.cancel': 'Cancelar',
  'common.dismiss': 'Ocultar',
};

const pt: TranslationTable = {
  'nav.market': 'Mercado',
  'nav.partners': 'Parceiros',
  'nav.orders': 'Pedidos',
  'nav.alerts': 'Alertas',
  'nav.accounts': 'Contas',
  'nav.verify': 'Verificar',
  'nav.tools': 'Ferramentas',
  'nav.scanQr': 'Ler QR',
  'nav.signIn': 'Entrar',
  'nav.signOut': 'Sair',
  'nav.quickActions': 'Ações rápidas',
  'nav.orderManifest': 'Manifesto',
  'nav.publishListing': 'Publicar lote',
  'nav.myListings': 'Meus lotes',
  'nav.scanOrderQr': 'Ler QR do pedido',
  'nav.accountLocator': 'Conta & Localizador',
  'nav.signInRegister': 'Entrar / Cadastrar',
  'nav.kycVerification': 'Verificação KYC',
  'nav.adminSignIn': 'Acesso Admin',
  'nav.policiesSupport': 'Políticas & Suporte',
  'nav.piNetwork': 'Rede Pi',
  'nav.sandbox': 'Sandbox',
  'nav.mainnet': 'Mainnet',
  'nav.language': 'Idioma',
  'nav.installApp': 'Instalar app',
  'nav.installIos': 'Instalar no iPhone',

  'hero.eyebrow': 'Bolsa Agrícola {network} · Fornecimento Direto',
  'hero.title': 'Contratos diretos de safra liquidados na Pi Network',
  'hero.subtitle':
    'Conecte fazendas verificadas a compradores atacadistas e distribuidores. Trave preços no atacado, acompanhe a cadeia fria e libere o escrow em Pi.',
  'hero.browseLots': 'Explorar lotes',
  'hero.statVolume': 'Volume ativo de safra',
  'hero.statNetwork': 'Rede global',
  'hero.statPartners': '{count} Parceiros',
  'hero.statRail': 'Via de liquidação',
  'hero.statMargin': 'Margem direta',
  'hero.statMarginVal': '0% Taxa de corretor',
  'hero.volumeShort': 'Volume:',
  'hero.networkShort': 'Rede:',
  'hero.modeShort': 'Modo de rede:',
  'hero.accountProfile': 'Conta & Perfil',

  'market.eyebrow': 'Alimentos · Produtos acabados · Insumos agrícolas',
  'market.title': 'Mercado atacadista',
  'market.allLots': 'Todos os lotes',
  'market.searchPlaceholder': 'Buscar cultura, fazenda ou região...',
  'market.allRegions': 'Todas as regiões',
  'market.allSections': 'Todas as seções',
  'market.sortLatest': 'Mais recentes',
  'market.sortPriceAsc': 'Menor preço',
  'market.sortPriceDesc': 'Maior preço',
  'market.sortQtyDesc': 'Maior volume',

  'role.farmer': 'Produtor',
  'role.trader': 'Comerciante',
  'role.distributor': 'Distribuidor',
  'role.consumer': 'Consumidor',

  'offline.bannerOffline':
    'Modo offline — Leituras QR e arquivos POD ficam na fila local e sincronizam automaticamente quando o sinal voltar.',
  'offline.bannerPending': '{count} item(ns) aguardando sincronização.',
  'offline.bannerSyncing': 'Sincronizando {count} registro(s)...',
  'offline.syncNow': 'Sincronizar',
  'offline.queueTitle': 'Fila de sincronização offline',
  'offline.queueSubtitle': 'Leituras QR, fotos e assinaturas coletadas em áreas rurais sem sinal.',
  'offline.emptyQueue': 'Todas as entregas e comprovantes POD estão sincronizados.',
  'offline.statusQueued': 'Na fila offline',
  'offline.statusSyncing': 'Sincronizando...',
  'offline.statusFailed': 'Requer atenção',
  'offline.retry': 'Tentar de novo',
  'offline.remove': 'Remover',
  'offline.clearFailed': 'Limpar falhas',
  'offline.signInToSync': 'Entre para sincronizar entregas',
  'offline.queuedDeliveryToast':
    'Salvo offline ({orderNumber}). Será enviado e confirmado automaticamente ao reconectar.',
  'offline.syncedDeliveryToast': '{count} entrega(s) sincronizada(s) com sucesso.',
  'offline.photosQueued': '{count} foto(s) na fila offline',
  'offline.signatureQueued': 'Assinatura salva na fila offline',

  'pod.modalHeader': 'QR do Romaneio & Comprovante de Entrega (POD)',
  'pod.releaseCodeLabel': 'Código de liberação',
  'pod.releaseCodePlaceholder': 'Código de 6 caracteres do QR',
  'pod.arrivalPhotosLabel': 'Fotos da carga na chegada (POD opcional)',
  'pod.arrivalPhotosHelp': 'Anexe lacre, caixas descarregadas ou balança (máx. 3).',
  'pod.signatureTitle': 'Assinatura do recebedor / distribuidor (POD)',
  'pod.signerPlaceholder': 'Nome completo do assinante',
  'pod.sigAttached': 'Assinatura anexada',
  'pod.sigQueuedOffline': 'Assinatura salva offline — envio ao reconectar',
  'pod.sigHintReady': 'Toque em "Anexar assinatura" antes de confirmar',
  'pod.sigHintEmpty': 'Assine na caixa usando o dedo ou mouse',
  'pod.clear': 'Limpar',
  'pod.attachSignature': 'Anexar assinatura',
  'pod.attached': 'Anexada',
  'pod.confirmReleaseBtn': 'Confirmar entrega e liberar Pi (A2U)',
  'pod.queueOfflineBtn': 'Salvar entrega na fila offline',
  'pod.queuedTitle': 'Salvo offline para sincronização automática',
  'pod.queuedBody':
    'Código QR, fotos e assinatura estão protegidos neste aparelho e serão enviados automaticamente quando a conexão voltar.',
  'pod.addFile': 'Adicionar',
  'pod.uploading': 'Verificando e enviando...',

  'footer.tagline': 'Bolsa agrícola atacadista na Pi Mainnet',
  'footer.support': 'Suporte: {email}',
  'footer.adminQueue': 'Fila Admin',
  'footer.stats': '{lots} lotes ativos · {partners} parceiros',
  'common.close': 'Fechar',
  'common.cancel': 'Cancelar',
  'common.dismiss': 'Dispensar',
};

const sw: TranslationTable = {
  'nav.market': 'Soko',
  'nav.partners': 'Washirika',
  'nav.orders': 'Maagizo',
  'nav.alerts': 'Tahadhari',
  'nav.accounts': 'Akaunti',
  'nav.verify': 'Thibitisha',
  'nav.tools': 'Zana',
  'nav.scanQr': 'Changanua QR',
  'nav.signIn': 'Ingia',
  'nav.signOut': 'Toka',
  'nav.quickActions': 'Vitendo vya Haraka',
  'nav.orderManifest': 'Orodha ya Agizo',
  'nav.publishListing': 'Chapisha Zao',
  'nav.myListings': 'Mazao Yangu',
  'nav.scanOrderQr': 'Changanua QR ya Agizo',
  'nav.accountLocator': 'Akaunti & Eneo',
  'nav.signInRegister': 'Ingia / Jisajili',
  'nav.kycVerification': 'Uthibitisho wa KYC',
  'nav.adminSignIn': 'Kuingia kwa Msimamizi',
  'nav.policiesSupport': 'Sera & Msaada',
  'nav.piNetwork': 'Mtandao wa Pi',
  'nav.sandbox': 'Sandbox',
  'nav.mainnet': 'Mainnet',
  'nav.language': 'Lugha',
  'nav.installApp': 'Sakinisha App',
  'nav.installIos': 'Sakinisha kwenye iPhone',

  'hero.eyebrow': 'Soko la Kilimo la {network} · Ugavi wa Moja kwa Moja',
  'hero.title': 'Mikataba ya mavuno inayolipwa moja kwa moja kupitia Pi Network',
  'hero.subtitle':
    'Unganisha mashamba yaliyothibitishwa na wanunuzi wa jumla na wasambazaji. Funga bei za jumla, fuatilia mnyororo baridi, na toa malipo ya escrow kwa Pi.',
  'hero.browseLots': 'Tazama Mazao',
  'hero.statVolume': 'Kiwango cha Mavuno Hai',
  'hero.statNetwork': 'Mtandao wa Kimataifa',
  'hero.statPartners': 'Washirika {count}',
  'hero.statRail': 'Njia ya Malipo',
  'hero.statMargin': 'Faida ya Moja kwa Moja',
  'hero.statMarginVal': '0% Ada ya Dalali',
  'hero.volumeShort': 'Kiwango:',
  'hero.networkShort': 'Mtandao:',
  'hero.modeShort': 'Hali ya Mtandao:',
  'hero.accountProfile': 'Akaunti & Wasifu',

  'market.eyebrow': 'Vyakula · Bidhaa Zilizosindikwa · Pembejeo za Shamba',
  'market.title': 'Soko la Jumla',
  'market.allLots': 'Mazao Yote',
  'market.searchPlaceholder': 'Tafuta zao, shamba, au eneo...',
  'market.allRegions': 'Maeneo Yote',
  'market.allSections': 'Sehemu Zote',
  'market.sortLatest': 'Mpya Zaidi',
  'market.sortPriceAsc': 'Bei: Chini kwenda Juu',
  'market.sortPriceDesc': 'Bei: Juu kwenda Chini',
  'market.sortQtyDesc': 'Kiwango Kikubwa',

  'role.farmer': 'Mkulima',
  'role.trader': 'Mfanyabiashara',
  'role.distributor': 'Msambazaji',
  'role.consumer': 'Mnunuzi',

  'offline.bannerOffline':
    'Hali ya Nje ya Mtandao — Usomaji wa QR na picha za POD zinahifadhiwa na zitatumwa mtandao ukirudi.',
  'offline.bannerPending': 'Rekodi {count} zinasubiri kusawazishwa.',
  'offline.bannerSyncing': 'Inasawazisha rekodi {count}...',
  'offline.syncNow': 'Sawazisha Sasa',
  'offline.queueTitle': 'Foleni ya Usawazishaji Nje ya Mtandao',
  'offline.queueSubtitle': 'Usomaji wa QR, picha, na saini zilizokusanywa vijijini bila mtandao.',
  'offline.emptyQueue': 'Uthibitisho wote wa uwasilishaji na POD umesawazishwa.',
  'offline.statusQueued': 'Kwenye foleni',
  'offline.statusSyncing': 'Inasawazisha...',
  'offline.statusFailed': 'Inahitaji ukaguzi',
  'offline.retry': 'Jaribu tena',
  'offline.remove': 'Ondoa',
  'offline.clearFailed': 'Futa zilizoshindwa',
  'offline.signInToSync': 'Ingia ili kusawazisha',
  'offline.queuedDeliveryToast':
    'Imehifadhiwa nje ya mtandao ({orderNumber}). Itatumwa moja kwa moja mtandao ukirudi.',
  'offline.syncedDeliveryToast': 'Rekodi {count} za uwasilishaji zimesawazishwa.',
  'offline.photosQueued': 'Picha {count} zimewekwa kwenye foleni',
  'offline.signatureQueued': 'Saini imehifadhiwa kwa usawazishaji',

  'pod.modalHeader': 'QR ya Shehena & Uthibitisho wa Kupokea (POD)',
  'pod.releaseCodeLabel': 'Msimbo wa Kufungua Malipo',
  'pod.releaseCodePlaceholder': 'Ingiza herufi 6 kutoka QR',
  'pod.arrivalPhotosLabel': 'Picha za Mizigo Kufika (Hiari)',
  'pod.arrivalPhotosHelp': 'Ambatisha picha za mzigo au mizani (isizidi 3).',
  'pod.signatureTitle': 'Saini ya Mpokeaji / Msambazaji (POD)',
  'pod.signerPlaceholder': 'Jina kamili la mwenye saini',
  'pod.sigAttached': 'Saini imeambatishwa',
  'pod.sigQueuedOffline': 'Saini imehifadhiwa nje ya mtandao — itatumwa ukirejea hewani',
  'pod.sigHintReady': 'Bonyeza "Ambatisha Saini" kabla ya kuthibitisha',
  'pod.sigHintEmpty': 'Weka saini ndani ya kisanduku kwa kidole au kipanya',
  'pod.clear': 'Futa',
  'pod.attachSignature': 'Ambatisha Saini',
  'pod.attached': 'Imeambatishwa',
  'pod.confirmReleaseBtn': 'Thibitisha Kupokea & Toa Pi (A2U)',
  'pod.queueOfflineBtn': 'Hifadhi Uwasilishaji Nje ya Mtandao',
  'pod.queuedTitle': 'Imehifadhiwa kwa Usawazishaji Otomatiki',
  'pod.queuedBody':
    'Msimbo wa QR, picha, na saini vimehifadhiwa salama kwenye kifaa hiki na vitatumwa mara tu mtandao utakaporejea.',
  'pod.addFile': 'Ongeza Faili',
  'pod.uploading': 'Inakagua na kupakia...',

  'footer.tagline': 'Soko la Jumla la Kilimo kwenye Pi Mainnet',
  'footer.support': 'Msaada: {email}',
  'footer.adminQueue': 'Foleni ya Msimamizi',
  'footer.stats': 'Mazao {lots} hai · Washirika {partners}',
  'common.close': 'Funga',
  'common.cancel': 'Ghairi',
  'common.dismiss': 'Ondoa',
};

const hi: TranslationTable = {
  'nav.market': 'बाज़ार',
  'nav.partners': 'साझेदार',
  'nav.orders': 'ऑर्डर',
  'nav.alerts': 'अलर्ट',
  'nav.accounts': 'खाते',
  'nav.verify': 'सत्यापन',
  'nav.tools': 'उपकरण',
  'nav.scanQr': 'QR स्कैन',
  'nav.signIn': 'साइन इन',
  'nav.signOut': 'साइन आउट',
  'nav.quickActions': 'त्वरित कार्य',
  'nav.orderManifest': 'ऑर्डर सूची',
  'nav.publishListing': 'लॉट प्रकाशित करें',
  'nav.myListings': 'मेरे लॉट',
  'nav.scanOrderQr': 'ऑर्डर QR स्कैन करें',
  'nav.accountLocator': 'खाता और लोकेटर',
  'nav.signInRegister': 'साइन इन / पंजीकरण',
  'nav.kycVerification': 'KYC सत्यापन',
  'nav.adminSignIn': 'एडमिन साइन इन',
  'nav.policiesSupport': 'नीतियां और सहायता',
  'nav.piNetwork': 'Pi नेटवर्क',
  'nav.sandbox': 'सैंडबॉक्स',
  'nav.mainnet': 'मेननेट',
  'nav.language': 'भाषा',
  'nav.installApp': 'ऐप इंस्टॉल करें',
  'nav.installIos': 'iPhone पर इंस्टॉल करें',

  'hero.eyebrow': '{network} कृषि एक्सचेंज · सीधी आपूर्ति',
  'hero.title': 'Pi Network पर सीधे फसल अनुबंध और सुरक्षित भुगतान',
  'hero.subtitle':
    'सत्यापित खेतों को थोक खरीदारों और क्षेत्रीय वितरकों से जोड़ें। थोक मूल्य लॉक करें, कोल्ड-चेन डिलीवरी ट्रैक करें और Pi में एस्क्रो जारी करें।',
  'hero.browseLots': 'लॉट देखें',
  'hero.statVolume': 'सक्रिय फसल मात्रा',
  'hero.statNetwork': 'वैश्विक नेटवर्क',
  'hero.statPartners': '{count} साझेदार',
  'hero.statRail': 'भुगतान प्रणाली',
  'hero.statMargin': 'सीधा व्यापार मार्जिन',
  'hero.statMarginVal': '0% ब्रोकर शुल्क',
  'hero.volumeShort': 'मात्रा:',
  'hero.networkShort': 'नेटवर्क:',
  'hero.modeShort': 'नेटवर्क मोड:',
  'hero.accountProfile': 'खाता और प्रोफ़ाइल',

  'market.eyebrow': 'खाद्य · तैयार उत्पाद · कृषि सामग्री',
  'market.title': 'थोक बाज़ार',
  'market.allLots': 'सभी लॉट',
  'market.searchPlaceholder': 'फसल, फार्म या क्षेत्र खोजें...',
  'market.allRegions': 'सभी क्षेत्र',
  'market.allSections': 'सभी श्रेणियां',
  'market.sortLatest': 'नवीनतम लॉट',
  'market.sortPriceAsc': 'कीमत: कम से अधिक',
  'market.sortPriceDesc': 'कीमत: अधिक से कम',
  'market.sortQtyDesc': 'सबसे अधिक मात्रा',

  'role.farmer': 'किसान',
  'role.trader': 'व्यापारी',
  'role.distributor': 'वितरक',
  'role.consumer': 'ग्राहक',

  'offline.bannerOffline':
    'ऑफ़लाइन मोड — QR स्कैन और POD फ़ाइलें स्थानीय रूप से सहेजी जाती हैं और नेटवर्क लौटते ही सिंक होती हैं।',
  'offline.bannerPending': '{count} फ़ील्ड रिकॉर्ड सिंक के लिए प्रतीक्षारत हैं।',
  'offline.bannerSyncing': '{count} कतारबद्ध रिकॉर्ड सिंक हो रहे हैं...',
  'offline.syncNow': 'अभी सिंक करें',
  'offline.queueTitle': 'ऑफ़लाइन सिंक कतार',
  'offline.queueSubtitle': 'कम नेटवर्क वाले ग्रामीण क्षेत्रों में कैप्चर किए गए QR स्कैन, फ़ोटो और हस्ताक्षर।',
  'offline.emptyQueue': 'सभी डिलीवरी और POD मीडिया सिंक हो चुके हैं।',
  'offline.statusQueued': 'ऑफ़लाइन कतार में',
  'offline.statusSyncing': 'सिंक हो रहा है...',
  'offline.statusFailed': 'ध्यान आवश्यक',
  'offline.retry': 'पुनः प्रयास करें',
  'offline.remove': 'हटाएं',
  'offline.clearFailed': 'विफल हटाएं',
  'offline.signInToSync': 'सिंक करने के लिए साइन इन करें',
  'offline.queuedDeliveryToast':
    'ऑफ़लाइन सहेजा गया ({orderNumber})। नेटवर्क लौटने पर यह स्वतः अपलोड और पुष्टि हो जाएगा।',
  'offline.syncedDeliveryToast': '{count} ऑफ़लाइन डिलीवरी रिकॉर्ड सफलतापूर्वक सिंक हुए।',
  'offline.photosQueued': '{count} फ़ोटो ऑफ़लाइन कतार में',
  'offline.signatureQueued': 'हस्ताक्षर ऑफ़लाइन कतार में सहेजा गया',

  'pod.modalHeader': 'ऑर्डर वेबिल QR और डिलीवरी प्रमाण (POD)',
  'pod.releaseCodeLabel': 'डिलीवरी रिलीज़ कोड',
  'pod.releaseCodePlaceholder': 'QR से 6-अक्षर का कोड दर्ज करें',
  'pod.arrivalPhotosLabel': 'आगमन माल फ़ोटो (वैकल्पिक POD)',
  'pod.arrivalPhotosHelp': 'सील, उतारे गए क्रेट या तौल कांटे की फ़ोटो जोड़ें (अधिकतम 3)।',
  'pod.signatureTitle': 'प्राप्तकर्ता / वितरक हस्ताक्षर (POD)',
  'pod.signerPlaceholder': 'हस्ताक्षरकर्ता का पूरा नाम',
  'pod.sigAttached': 'हस्ताक्षर संलग्न है',
  'pod.sigQueuedOffline': 'हस्ताक्षर ऑफ़लाइन सहेजा गया — कनेक्शन पर अपलोड होगा',
  'pod.sigHintReady': 'पुष्टि करने से पहले "हस्ताक्षर संलग्न करें" दबाएं',
  'pod.sigHintEmpty': 'बॉक्स के अंदर उंगली या माउस से हस्ताक्षर करें',
  'pod.clear': 'साफ़ करें',
  'pod.attachSignature': 'हस्ताक्षर संलग्न करें',
  'pod.attached': 'संलग्न',
  'pod.confirmReleaseBtn': 'डिलीवरी पुष्टि करें और Pi जारी करें (A2U)',
  'pod.queueOfflineBtn': 'डिलीवरी व POD ऑफ़लाइन सहेजें',
  'pod.queuedTitle': 'ऑटो-सिंक के लिए ऑफ़लाइन सहेजा गया',
  'pod.queuedBody':
    'आपका QR कोड, फ़ोटो और हस्ताक्षर इस डिवाइस पर सुरक्षित हैं और सिग्नल लौटते ही स्वतः सिंक हो जाएंगे।',
  'pod.addFile': 'फ़ाइल जोड़ें',
  'pod.uploading': 'सत्यापित और अपलोड हो रहा है...',

  'footer.tagline': 'Pi Network पर थोक कृषि एक्सचेंज · सैंडबॉक्स और मेननेट',
  'footer.support': 'सहायता: {email}',
  'footer.adminQueue': 'एडमिन कतार',
  'footer.stats': '{lots} सक्रिय लॉट · {partners} साझेदार',
  'common.close': 'बंद करें',
  'common.cancel': 'रद्द करें',
  'common.dismiss': 'हटाएं',
};

const TRANSLATIONS: Record<AppLocale, TranslationTable> = {
  en,
  fr,
  es,
  pt,
  sw,
  hi,
};

function detectInitialLocale(): AppLocale {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved && saved in TRANSLATIONS) {
      return saved as AppLocale;
    }
    const navLang = (window.navigator.language || 'en').slice(0, 2).toLowerCase();
    if (navLang in TRANSLATIONS) {
      return navLang as AppLocale;
    }
  } catch {
    // Ignore storage access errors in restricted webviews
  }
  return 'en';
}

interface I18nContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  t: (key) => en[key],
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<AppLocale>(() => detectInitialLocale());

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      } catch {
        // Ignore storage write failure
      }
      document.documentElement.lang = next;
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>): string => {
      const table = TRANSLATIONS[locale] || en;
      let raw = table[key] ?? en[key] ?? String(key);
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          raw = raw.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
      }
      return raw;
    },
    [locale]
  );

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
