'use strict';

const TRANSLATIONS = {
  tr: {
    my_games: "OYUNLARIM",
    add_game: "Oyun Ekle",
    welcome_title: "Hoş Geldin!",
    welcome_sub: "Sol panelden bir oyun seç veya yeni oyun ekle.",
    welcome_add_btn: "＋ İlk Oyununu Ekle",
    settings_title: "Ayarlar",
    delete_game_title: "Oyunu Sil",
    clear: "Temizle",
    no_sessions: "Henüz oturum yok",
    cancel: "Vazgeç",
    save: "Kaydet",
    add: "Ekle",
    yes: "Evet",

    today: "Bugün",
    total: "Toplam",
    best: "En Uzun",
    session: "Oturum",
    session_history: "Oturum Geçmişi",

    settings_modal_title: "Global Ayarlar",
    settings_section_afk: "Oyun İçi AFK",
    settings_afk_label: "Oyun açıkken hiç input olmayınca ne kadar sonra dursun?",
    settings_afk_hint: "Grafik ayarlarında, menüde mouse/klavye yoksa. <strong>0 = kapalı</strong>",
    settings_section_alttab: "Alt-Tab Toleransı",
    settings_alttab_enabled_label: "Oyun arka plandayken sayacı otomatik duraklat",
    settings_alttab_label: "Oyun arka planda kaç saniye kalabilsin?",
    settings_alttab_hint: "Bu süre geçince sayaç duraklatılır ve arka planda geçen tolerans süresi geri düşülür. <strong>0 = anında duraklat</strong>",
    setting_instant: "Anında",
    settings_section_autosave: "Otomatik Kaydetme",
    settings_autosave_label: "Oyun kapanınca oturumu otomatik kaydet ve bitir",
    settings_autosave_hint: "İşaretli ise, oyun kapandığında oturum sonlandırılır ve kaydedilir. İşaretsiz ise, oturum sadece duraklatılır.",
    settings_min_session_label: "Minimum oturum kaydetme süresi",
    settings_min_session_hint: "Bu süreden kısa oturumlar geçmişe kaydedilmez (en fazla 10 dk). <strong>0 = kapalı</strong>",
    settings_section_system: "Sistem",
    settings_startup_label: "Sistem başlangıcında minimize olarak çalıştır",
    settings_startup_hint: "Uygulama Windows açıldığında otomatik olarak arka planda (sistem tepsisinde) başlar.",
    settings_autolaunch_game_label: "Oyun açıldığında uygulamayı otomatik başlat",
    settings_autolaunch_game_hint: "Ana uygulama PC açılışında başlatılmasa bile, hafif arka plan izleyicisi kayıtlı bir oyun açıldığında uygulamayı otomatik olarak sistem tepsisinde başlatır.",
    settings_closetotray_label: "Sistem tepsisine küçült",
    settings_closetotray_hint: "Pencereyi kapatırken, çıkış yapmak yerine uygulamayı sistem tepsisine küçült",
    about_rights: "Tüm Hakları Saklıdır.",
    settings_section_lang: "Dil / Language",

    add_game_modal_title: "Oyun Ekle",
    game_name_label: "Oyun Adı",
    game_name_placeholder: "Örn: Resident Evil 2",
    tab_manual: "Manuel EXE",
    tab_scan: "Şu An Açık",
    process_name_label: "Process Adı (.exe)",
    process_name_placeholder: "Örn: re2.exe, Minecraft.exe",
    scan_btn_idle: "Çalışan Processleri Tara",
    scan_btn_loading: "Taranıyor…",
    scan_btn_again: "Yeniden Tara",
    scan_hint: "Taramak için butona bas",
    scan_no_procs: "Hiç process bulunamadı",
    scan_error: "Hata oluştu",
    scan_electron_required: "Electron gerekli",

    confirm_title: "Emin misin?",
    confirm_delete_session_title: "Oturumu Sil",
    confirm_delete_session_text: "Bu oturum kalıcı olarak silinecek.",
    confirm_stop_session_title: "Oturumu Bitir",
    confirm_stop_session_text: "Oturumu kaydedip bitir? (DURATION)",
    confirm_clear_sessions_title: "Oturumları Temizle",
    confirm_clear_sessions_text: "COUNT oturum silinecek.",
    confirm_delete_game_title: "Oyunu Sil",
    confirm_delete_game_text: '"NAME" ve tüm oturumları silinecek.',
    confirm_update_title: "Güncellemeyi Uygula",
    confirm_update_text: "Uygulama kapatılıp en son sürüm yüklenecek. Şimdi yeniden başlatılsın mı?",

    status_ready: "Hazır",
    status_running: "Çalışıyor",
    status_paused: "Duraklatıldı",
    status_autopaused: "Hareketsizlik",

    badge_waiting: "Oturum bekleniyor",
    badge_paused: "Duraklatıldı",
    badge_running: "Çalışıyor",

    exe_not_assigned: "EXE atanmamış",
    exe_watching: "EXE izleniyor",
    exe_manual_mode: "Manuel mod",
    exe_running: "NAME çalışıyor",
    exe_waiting: "Bekleniyor",
    exe_none: "EXE yok",

    inact_afk_tolerance: "AFK toleransı",
    inact_ingame_afk: "Oyun içi AFK",
    inact_alttab_time: "Alt-tab süresi",

    toast_afk_paused: "⏸ AFK — duraklatıldı",
    toast_returned_resumed: "▶ Oyuna döndün — devam ediyor",
    toast_ingame_afk_paused: "⏸ Oyun içi AFK — duraklatıldı",
    toast_alttab_paused: "⏸ Oyun arka planda — duraklatıldı",
    toast_session_saved: "✅ Oturum kaydedildi!",
    toast_game_opened: "🟢 NAME açıldı — sayaç başladı",
    toast_game_closed_saved: "🔴 NAME kapandı — oturum otomatik kaydedildi",
    toast_game_closed_paused: "🔴 NAME kapandı — duraklatıldı",
    toast_settings_saved: "✅ Ayarlar kaydedildi",
    toast_session_deleted: "🗑 Oturum silindi",
    toast_sessions_cleared: "🗑 Oturumlar temizlendi",
    toast_game_deleted: "🗑 Oyun silindi",
    undo: "Geri Al",
    toast_undo_done: "🔄 İşlem geri alındı",
    toast_err_game_name: "⚠️ Oyun adı gir",
    toast_err_select_list: "⚠️ Listeden seç",
    toast_game_added: '✅ "NAME" eklendi',
    toast_prev_session_resumed: "🔄 Önceki oturum devam ettiriliyor…",
    toast_exe_updated: "Takip edilen EXE dosyası güncellendi",
    toast_game_not_running_paused: "⚠️ Oyun çalışmadığı için sayaç duraklatıldı",
    toast_game_not_running_cancelled: "⚠️ Oyun çalışmadığı için sayaç iptal edildi",
    toast_session_too_short: "⚠️ Oturum minimum süreden (DURATION) kısa olduğu için kaydedilmedi",
    prompt_change_exe_title: "Takip Edilen EXE Değiştir",
    prompt_change_exe_label: "İzlenecek process adını (.exe) girin:",

    dur_hour: "sa",
    dur_min: "dk",
    dur_sec: "sn",
    date_today: "Bugün",
    date_yesterday: "Dün",
    no_games_yet: "Henüz oyun yok",

    start: "Başlat",
    pause: "Duraklat",
    resume: "Devam",
    stop: "Bitir",

    check_updates: "Güncellemeleri Denetle",
    update_checking: "Güncellemeler denetleniyor...",
    update_available: "Yeni sürüm (vVERSION) mevcut. İndiriliyor...",
    update_not_available: "Uygulama güncel. En son sürümü kullanıyorsunuz.",
    update_downloading: "İndiriliyor: %PERCENT%",
    update_downloaded: "Güncelleme hazır. Yüklemek için Yeniden Başlat.",
    update_error: "Güncelleme hatası: MSG",
    update_btn_restart: "Yeniden Başlat",
    update_installing: "Güncelleme kuruluyor, lütfen bekleyin...",
    update_btn_installing: "Kuruluyor...",
    menu_launch: "Oyunu Başlat",
    menu_open_location: "Dosya Konumunu Aç",
    menu_change_icon: "Özel Simge Seç...",
    menu_reset_icon: "Simgeyi Sıfırla",
    menu_change_color: "Vurgu Rengini Değiştir",
    menu_rename: "Oyunu Yeniden Adlandır",
    menu_change_exe: "Takip Edilen EXE Değiştir...",
    menu_clear_sessions: "Oturum Geçmişini Temizle",
    menu_delete: "Oyunu Sil",

    settings_section_maintenance: "Bakım ve Veri",
    settings_reset_btn: "Ayarları Sıfırla",
    settings_delete_all_data_btn: "Tüm Verileri Temizle (Oyunlar & Oturumlar)",
    confirm_reset_settings_title: "Ayarları Sıfırla",
    confirm_reset_settings_text: "Tüm ayarlar varsayılan değerlerine sıfırlanacak. Devam etmek istiyor musunuz?",
    confirm_delete_all_data_title: "Tüm Verileri Sil",
    confirm_delete_all_data_text: "DİKKAT: Kayıtlı tüm oyunlarınız ve oturum geçmişleriniz kalıcı olarak silinecek! Bu işlem geri alınamaz. Devam etmek istiyor musunuz?",
    toast_settings_reset: "🔄 Ayarlar varsayılana sıfırlandı",
    toast_all_data_deleted: "🗑 Tüm oyunlar ve oturum geçmişleri silindi",

    // DLC / Sub-timers
    dlc_title: "DLC'ler & Alt Hedefler",
    dlc_overall: "Tümü / Genel",
    dlc_main_game: "Ana Oyun",
    dlc_add_btn: "＋ DLC Ekle",
    dlc_add_prompt_title: "DLC Ekle",
    dlc_add_prompt_label: "DLC veya Alt Hedef Adı:",
    dlc_name_placeholder: "Örn: Shadow of the Erdtree",
    confirm_delete_dlc_title: "DLC'yi Sil",
    confirm_delete_dlc_text: "Bu DLC silinecek. Mevcut oturumları silinmeyecek fakat etiketsiz kalacaktır. Devam etmek istiyor musunuz?",
    toast_dlc_added: '✅ "NAME" eklendi',
    toast_dlc_deleted: '🗑 DLC silindi',
    toast_err_dlc_name: "⚠️ DLC adı gir",
    confirm_delete_selected_dlc_title: "Seçilen DLC'leri Sil",
    confirm_delete_selected_dlc_text: "Seçilen COUNT DLC/alt hedef silinecek. Mevcut oturumları silinmeyecek fakat etiketsiz kalacaktır. Devam etmek istiyor musunuz?",
    toast_selected_dlc_deleted: "🗑 Seçilen DLC'ler silindi",
    toast_err_no_dlc_selected: "⚠️ Hiç DLC seçilmedi",

    // Multi-select sessions
    select: "Seç",
    selected: "Seçildi",
    selected_count: "COUNT seçildi",
    select_all: "Tümünü Seç",
    confirm_delete_selected_title: "Seçilenleri Sil",
    confirm_delete_selected_text: "Seçilen COUNT oturum kalıcı olarak silinecek. Devam etmek istiyor musunuz?",
    toast_selected_deleted: "🗑 Seçilen oturumlar silindi",
    toast_err_no_selected: "⚠️ Hiç oturum seçilmedi",

    // HLTB
    hltb_main_story: "Ana Hikaye",
    hltb_main_extras: "Ana + Ekstralar",
    hltb_completionist: "%100 / Tamamlayıcı",
    hltb_search_title: "HowLongToBeat Eşleştirme",
    hltb_search_placeholder: "Oyun adı...",
    hltb_button_search: "Ara",
    hltb_link_manually: "HLTB Eşleştir",
    hltb_update: "Güncelle",
    hltb_unlink: "Eşleşmeyi Kaldır",
    confirm_unlink_hltb_title: "Eşleşmeyi Kaldır",
    confirm_unlink_hltb_text: "HowLongToBeat eşleşmesi kaldırılacak. Emin misiniz?",
    hltb_fetching: "Aranıyor...",
    hltb_no_results: "Eşleşen oyun bulunamadı.",
    hltb_not_matched: "HowLongToBeat verisi eşleştirilmemiş.",
    toast_hltb_linked: "✅ HowLongToBeat verisi eşleştirildi!",
    toast_hltb_unlinked: "🗑 Eşleşme kaldırıldı",
    toast_hltb_fetch_failed: "⚠️ HLTB verileri alınamadı",
    hltb_matched_label: "HowLongToBeat Eşleşmesi",
    hltb_dlc_matched_label: "DLC Eşleşmesi",
    reset_name: "İsmi Sıfırla",
    hltb_match_optional: "HowLongToBeat Eşleştirmesi (Opsiyonel)",
    hltb_searching: "Aranıyor...",
    hltb_select_hint: "Eşleştirmek için bir oyuna tıklayın.",
    hltb_status_matched: "Eşleşti",
    hltb_rating: "Puan",
    tt_rating_badge: "İnceleme Puanı (Tıkla ve İncelemeleri Gör)",
    tt_metacritic: "Metacritic Puanları (Metascore / Kullanıcı Puanı) - Tıkla ve Metacritic Sayfasına Git",
    tt_ign: "IGN Puanı (Tıkla ve IGN İncelemesine Git)",
    tt_opencritic: "OpenCritic Puanı (Ortalama / Tavsiye Etme Oranı) - Tıkla ve OpenCritic Sayfasına Git",

    // Tooltips
    tt_settings: "Global ayarları ve tercihleri yapılandır",
    tt_browse_exe: "Bilgisayardan oyunun çalıştırılabilir (.exe) dosyasını seç",
    tt_update_ready: "Güncelleme hazır! Yüklemek ve yeniden başlatmak için tıklayın.",
    tt_min: "Pencereyi simge durumuna küçült",
    tt_max: "Pencereyi boyutlandır / tam ekran yap",
    tt_close: "Uygulamayı kapat",
    tt_add_game: "Takip etmek için kütüphaneye yeni oyun ekle",
    tt_sidebar_collapse: "Kenar çubuğunu daralt",
    tt_sidebar_expand: "Kenar çubuğunu genişlet",
    tt_delete_game: "Seçili oyunu ve tüm oturum verilerini sil",
    tt_start: "Oyun süresini kaydetmeye başla",
    tt_pause: "Zamanlayıcıyı geçici olarak duraklat",
    tt_stop: "Mevcut oturumu bitir ve geçmişe kaydet",
    tt_select_dlc: "Çoklu seçip silmek için DLC seçim modunu aç",
    tt_add_dlc: "Yeni bir DLC veya alt hedef tanımla",
    tt_select_sessions: "Çoklu seçip silmek için oturum seçim modunu aç",
    tt_clear_sessions: "Bu oyunun tüm oturum geçmişini temizle",
    tt_hltb_link: "HowLongToBeat verilerini aramak ve eşleştirmek için pencere açar",
    tt_hltb_unlink: "Bu oyunun HowLongToBeat verileriyle olan eşleşmesini kaldır",

    manual_session_add_btn: "＋ Oturum Ekle",
    add_session_modal_title: "Manuel Oturum Ekle",
    edit_session_modal_title: "Oturumu Düzenle",
    session_date_label: "Tarih",
    session_time_label: "Saat",
    session_duration_label: "Oyun Süresi",
    duration_hours_placeholder: "Saat",
    duration_minutes_placeholder: "Dakika",
    duration_seconds_placeholder: "Saniye",
    target_label: "Hedef (Genel / DLC)",
    toast_err_session_duration: "⚠️ Lütfen geçerli bir süre girin (en az 1 saniye)",
    toast_manual_session_added: "✅ Manuel oturum başarıyla eklendi!",
    toast_session_updated: "✅ Oturum başarıyla güncellendi!",
    tt_add_session: "Manuel oturum ekle",
    tt_edit_session: "Oturumu düzenle",
    session_note_label: "Not (Opsiyonel)",
    session_note_add_label: "Yeni Not Ekle",
    session_note_edit_label: "Notu Düzenle",
    session_note_placeholder: "Bu oturum hakkında kısa bir not ekle...",
    session_note_modal_title: "Oturum Notları",
    session_note_add_btn: "Not Ekle",
    session_note_close_btn: "Kapat",
    session_note_clear: "Tümünü Sil",
    session_note_existing_hint: "COUNT mevcut not korunacak (ek not yazabilirsin)",
    tt_session_note: "Oturum notlarını yönet",
    toast_session_note_saved: "✅ Oturum notu kaydedildi",
    toast_session_note_added: "✅ Oturum notu eklendi",
    toast_session_note_cleared: "🗑 Oturum notu silindi",
    toast_session_notes_cleared: "🗑 Tüm oturum notları silindi",
    color_picker_title: "Vurgu Rengi Seç",
    color_picker_brightness: "Parlaklık",
    color_picker_presets: "Hızlı Renkler",
    color_picker_auto_cover: "Kapak Rengi (Otomatik)",
    color_picker_reset_cover: "Kapak Rengine Dön",
    color_picker_reset_default: "Varsayılan Renge Dön",
    color_picker_revert_original: "Orijinal renge dön",

    // In-Game Overlay
    tt_overlay_toggle: "Oyun İçi Arayüzü Aç/Kapat",
    settings_tab_general: "Genel",
    settings_tab_overlay: "Oyun İçi Arayüz",
    overlay_preview_title: "Canlı Önizleme",
    overlay_preview_running: "Devam",
    overlay_preview_paused: "Duraklatıldı",
    overlay_preview_idle: "Durdu",
    overlay_section_activation: "Etkinleştirme & Görünürlük",
    overlay_enabled_label: "Oyun içi arayüzü (HUD) etkinleştir",
    overlay_enabled_hint: "Ekranın üstünde sayacın çalıştığını veya durduğunu gösteren hafif bir HUD penceresi açar.",
    overlay_visibility_label: "Görünürlük Modu",
    overlay_vis_active: "Sadece Aktifken",
    overlay_vis_always: "Her Zaman Göster",
    overlay_hotkey_label: "Klavye kısayolu ile aç/kapat",
    overlay_hotkey_change: "Değiştir",
    overlay_hotkey_listening: "Tuşlara basın… (Esc: İptal)",
    overlay_hotkey_reset: "Varsayılan kısayola dön (Ctrl+Shift+O)",
    overlay_hotkey_hint: "Ctrl veya Alt ile bir tuş (ör. Ctrl+Shift+O) ya da tek başına F2–F12 tuşlarını atayabilirsin.",
    overlay_hotkey_ok: "✓ Kısayol kullanıma hazır",
    overlay_hotkey_warn_gamer: "⚠️ Bu kısayol NVIDIA / AMD / Steam arayüzüyle çakışabilir, yine de kullanabilirsin.",
    overlay_hotkey_err_invalid: "Desteklenmeyen tuş kombinasyonu.",
    overlay_hotkey_err_win_key: "Windows (Win) tuşu içeren kısayollar sistem tarafından ayrıldığı için atanamaz.",
    overlay_hotkey_err_system: "Bu kısayol Windows veya tam ekran oyunlar için ayrılmıştır (örn. Alt+F4, Alt+Tab, Alt+Enter).",
    overlay_hotkey_err_common: "Bu kısayol genel kopyala/yapıştır veya tarayıcı işlemlerini bozacağı için engellendi.",
    overlay_hotkey_err_modifier: "Yazı yazmayı ve oyun kontrollerini bozmamak için Ctrl/Alt ile kombinasyon veya F2–F12 kullan.",
    overlay_hotkey_err_in_use: "Bu kısayol şu anda başka bir uygulama tarafından kullanılıyor. Farklı bir kombinasyon dene.",
    overlay_section_position: "Konum",
    overlay_position_label: "Ekran Konumu",
    overlay_pos_top_left: "Sol Üst",
    overlay_pos_top_center: "Üst Orta",
    overlay_pos_top_right: "Sağ Üst",
    overlay_pos_middle_left: "Sol Orta",
    overlay_pos_middle_right: "Sağ Orta",
    overlay_pos_bottom_left: "Sol Alt",
    overlay_pos_bottom_center: "Alt Orta",
    overlay_pos_bottom_right: "Sağ Alt",
    overlay_pos_custom: "Özel Konum",
    overlay_display_label: "Monitör",
    overlay_display_primary: "Ana Monitör",
    overlay_offset_x_label: "Yatay Kenar Boşluğu",
    overlay_offset_y_label: "Dikey Kenar Boşluğu",
    overlay_drag_btn: "Ekranda Sürükleyerek Yerleştir",
    overlay_drag_btn_active: "Konumu Kilitle (Bitti)",
    overlay_custom_coords_none: "Henüz özel konum seçilmedi",
    overlay_section_appearance: "Ölçek, Saydamlık ve Yazı Tipi",
    overlay_scale_label: "Ölçek",
    overlay_opacity_label: "Genel Saydamlık",
    overlay_bg_opacity_label: "Arka Plan Saydamlığı",
    overlay_bg_opacity_hint: "<strong>%0</strong> yaptığında arka plan kaybolur ve Afterburner gibi sadece yüzen yazı görünür.",
    overlay_font_label: "Yazı Tipi (Font)",
    overlay_section_colors: "Renkler",
    overlay_presets_label: "Hazır Temalar",
    overlay_color_text: "Metin",
    overlay_color_running: "Devam",
    overlay_color_paused: "Durdu",
    overlay_section_content: "İçerik",
    overlay_timer_mode_label: "Sayaç Modu",
    overlay_timer_session: "Mevcut Oturum",
    overlay_timer_total: "Toplam Süre",
    overlay_timer_mode_hint: "Mevcut Oturum sadece bu oturumu, Toplam Süre ise seçili oyun/DLC'nin tüm süresine eklenen toplamı gösterir.",
    overlay_show_status_label: "Durum etiketini göster (DEVAM / DURAKLATILDI)",
    overlay_show_game_label: "Oyun adını göster",
    overlay_fullscreen_tip: "Tam ekran oyunlarda HUD'un üstte kalması için oyunun görüntü modunu <strong>Çerçevesiz Tam Ekran (Borderless Windowed)</strong> olarak ayarlamanız önerilir.",
    toast_overlay_enabled: "🟢 Oyun içi arayüz açıldı",
    toast_overlay_disabled: "⚫ Oyun içi arayüz kapatıldı",
    overlay_reset_btn: "Arayüz Ayarlarını Sıfırla",
    toast_overlay_reset: "🔄 Arayüz ayarları varsayılana sıfırlandı",
    settings_single_reset_btn: "Varsayılana Sıfırla",
    settings_single_reset_hint: "İpucu: Tek bir ayarı sıfırlamak için üzerine sağ tıkla (kaydırıcılarda çift tık da çalışır).",
    toast_setting_reset: "🔄 Ayar varsayılana sıfırlandı"
  },
  en: {
    my_games: "MY GAMES",
    add_game: "Add Game",
    welcome_title: "Welcome!",
    welcome_sub: "Select a game from the left panel or add a new game.",
    welcome_add_btn: "＋ Add Your First Game",
    settings_title: "Settings",
    delete_game_title: "Delete Game",
    clear: "Clear",
    no_sessions: "No sessions yet",
    cancel: "Cancel",
    save: "Save",
    add: "Add",
    yes: "Yes",

    today: "Today",
    total: "Total",
    best: "Longest",
    session: "Sessions",
    session_history: "Session History",

    settings_modal_title: "Global Settings",
    settings_section_afk: "In-Game AFK",
    settings_afk_label: "Pause after how much keyboard/mouse inactivity?",
    settings_afk_hint: "Triggers if idle in game menus/settings. <strong>0 = disabled</strong>",
    settings_section_alttab: "Alt-Tab Tolerance",
    settings_alttab_enabled_label: "Automatically pause timer when game is in background",
    settings_alttab_label: "How long can the game stay in background?",
    settings_alttab_hint: "After this, the timer pauses and deducts the background tolerance time. <strong>0 = pause immediately</strong>",
    setting_instant: "Instant",
    settings_section_autosave: "Auto-Save",
    settings_autosave_label: "Auto-save and end session when game closes",
    settings_autosave_hint: "If checked, closing the game will end and save the session. If unchecked, the session is paused.",
    settings_min_session_label: "Minimum session duration to save",
    settings_min_session_hint: "Sessions shorter than this will not be saved to history (max 10 min). <strong>0 = disabled</strong>",
    settings_section_system: "System",
    settings_startup_label: "Run minimized on system startup",
    settings_startup_hint: "The application starts automatically in the background (system tray) when Windows boots.",
    settings_autolaunch_game_label: "Auto-start app when a game launches",
    settings_autolaunch_game_hint: "Even if the main app does not start with Windows, a lightweight background watcher automatically launches it in the system tray when a tracked game opens.",
    settings_closetotray_label: "Minimize to system tray",
    settings_closetotray_hint: "When closing the window, minimize the application to the system tray instead of exiting",
    about_rights: "All Rights Reserved.",
    settings_section_lang: "Language / Dil",

    add_game_modal_title: "Add Game",
    game_name_label: "Game Name",
    game_name_placeholder: "e.g., Resident Evil 2",
    tab_manual: "Manual EXE",
    tab_scan: "Running Now",
    process_name_label: "Process Name (.exe)",
    process_name_placeholder: "e.g., re2.exe, Minecraft.exe",
    scan_btn_idle: "Scan Running Processes",
    scan_btn_loading: "Scanning…",
    scan_btn_again: "Scan Again",
    scan_hint: "Press button to scan",
    scan_no_procs: "No processes found",
    scan_error: "An error occurred",
    scan_electron_required: "Electron required",

    confirm_title: "Are you sure?",
    confirm_delete_session_title: "Delete Session",
    confirm_delete_session_text: "This session will be permanently deleted.",
    confirm_stop_session_title: "End Session",
    confirm_stop_session_text: "Save and end session? (DURATION)",
    confirm_clear_sessions_title: "Clear Sessions",
    confirm_clear_sessions_text: "COUNT sessions will be deleted.",
    confirm_delete_game_title: "Delete Game",
    confirm_delete_game_text: '"NAME" and all its sessions will be deleted.',
    confirm_update_title: "Apply Update",
    confirm_update_text: "The app will close to install the latest version. Restart now?",

    status_ready: "Ready",
    status_running: "Running",
    status_paused: "Paused",
    status_autopaused: "Inactivity",

    badge_waiting: "Waiting for session",
    badge_paused: "Paused",
    badge_running: "Running",

    exe_not_assigned: "EXE not assigned",
    exe_watching: "EXE watching",
    exe_manual_mode: "Manual mode",
    exe_running: "NAME is running",
    exe_waiting: "Waiting",
    exe_none: "No EXE",

    inact_afk_tolerance: "AFK tolerance",
    inact_ingame_afk: "In-game AFK",
    inact_alttab_time: "Alt-tab duration",

    toast_afk_paused: "⏸ AFK — paused",
    toast_returned_resumed: "▶ Returned to game — resumed",
    toast_ingame_afk_paused: "⏸ In-game AFK — paused",
    toast_alttab_paused: "⏸ Game in background — paused",
    toast_session_saved: "✅ Session saved!",
    toast_game_opened: "🟢 NAME launched — timer started",
    toast_game_closed_saved: "🔴 NAME closed — session saved automatically",
    toast_game_closed_paused: "🔴 NAME closed — paused",
    toast_settings_saved: "✅ Settings saved",
    toast_session_deleted: "🗑 Session deleted",
    toast_sessions_cleared: "🗑 Sessions cleared",
    toast_game_deleted: "🗑 Game deleted",
    undo: "Undo",
    toast_undo_done: "🔄 Action undone",
    toast_err_game_name: "⚠️ Please enter game name",
    toast_err_select_list: "⚠️ Please select from list",
    toast_game_added: '✅ "NAME" added',
    toast_prev_session_resumed: "🔄 Resuming previous session…",
    toast_exe_updated: "Watched EXE updated",
    toast_game_not_running_paused: "⚠️ Game not running — timer paused",
    toast_game_not_running_cancelled: "⚠️ Game not running — timer cancelled",
    toast_session_too_short: "⚠️ Session shorter than minimum duration (DURATION) — not saved",
    prompt_change_exe_title: "Change Watched EXE",
    prompt_change_exe_label: "Enter process name (.exe) to watch:",

    dur_hour: "h",
    dur_min: "m",
    dur_sec: "s",
    date_today: "Today",
    date_yesterday: "Yesterday",
    no_games_yet: "No games yet",

    start: "Start",
    pause: "Pause",
    resume: "Resume",
    stop: "Stop",

    check_updates: "Check for Updates",
    update_checking: "Checking for updates...",
    update_available: "New version (vVERSION) is available. Downloading...",
    update_not_available: "Application is up-to-date.",
    update_downloading: "Downloading: %PERCENT%",
    update_downloaded: "Update ready. Restart to install.",
    update_error: "Update error: MSG",
    update_btn_restart: "Restart Now",
    update_installing: "Installing update, please wait...",
    update_btn_installing: "Installing...",
    menu_launch: "Launch Game",
    menu_open_location: "Open File Location",
    menu_change_icon: "Choose Custom Icon...",
    menu_reset_icon: "Reset Icon",
    menu_change_color: "Change Accent Color",
    menu_rename: "Rename Game",
    menu_change_exe: "Change Watched EXE...",
    menu_clear_sessions: "Clear Session History",
    menu_delete: "Delete Game",

    settings_section_maintenance: "Maintenance & Data",
    settings_reset_btn: "Reset Settings",
    settings_delete_all_data_btn: "Delete All Data (Games & Sessions)",
    confirm_reset_settings_title: "Reset Settings",
    confirm_reset_settings_text: "All settings will be reset to their default values. Do you want to continue?",
    confirm_delete_all_data_title: "Delete All Data",
    confirm_delete_all_data_text: "WARNING: All your games and session history will be permanently deleted! This action cannot be undone. Do you want to continue?",
    toast_settings_reset: "🔄 Settings reset to defaults",
    toast_all_data_deleted: "🗑 All games and session history deleted",

    // DLC / Sub-timers
    dlc_title: "DLCs & Sub-targets",
    dlc_overall: "Overall",
    dlc_main_game: "Main Game",
    dlc_add_btn: "＋ Add DLC",
    dlc_add_prompt_title: "Add DLC",
    dlc_add_prompt_label: "DLC or Sub-target Name:",
    dlc_name_placeholder: "e.g., Shadow of the Erdtree",
    confirm_delete_dlc_title: "Delete DLC",
    confirm_delete_dlc_text: "This DLC will be deleted. Existing sessions will not be deleted but will lose their tag. Do you want to continue?",
    toast_dlc_added: '✅ "NAME" added',
    toast_dlc_deleted: '🗑 DLC deleted',
    toast_err_dlc_name: "⚠️ Please enter DLC name",
    confirm_delete_selected_dlc_title: "Delete Selected DLCs",
    confirm_delete_selected_dlc_text: "Selected COUNT DLCs/sub-targets will be deleted. Existing sessions will not be deleted but will lose their tag. Do you want to continue?",
    toast_selected_dlc_deleted: "🗑 Selected DLCs deleted",
    toast_err_no_dlc_selected: "⚠️ No DLCs selected",

    // Multi-select sessions
    select: "Select",
    selected: "Selected",
    selected_count: "COUNT selected",
    select_all: "Select All",
    confirm_delete_selected_title: "Delete Selected",
    confirm_delete_selected_text: "Selected COUNT sessions will be permanently deleted. Do you want to continue?",
    toast_selected_deleted: "🗑 Selected sessions deleted",
    toast_err_no_selected: "⚠️ No sessions selected",

    // HLTB
    hltb_main_story: "Main Story",
    hltb_main_extras: "Main + Extra",
    hltb_completionist: "Completionist",
    hltb_search_title: "HowLongToBeat Match",
    hltb_search_placeholder: "Game name...",
    hltb_button_search: "Search",
    hltb_link_manually: "Match HLTB",
    hltb_update: "Update",
    hltb_unlink: "Unlink",
    confirm_unlink_hltb_title: "Unlink Match",
    confirm_unlink_hltb_text: "HowLongToBeat match will be removed. Are you sure?",
    hltb_fetching: "Searching...",
    hltb_no_results: "No matching games found.",
    hltb_not_matched: "HowLongToBeat data is not matched.",
    toast_hltb_linked: "✅ HowLongToBeat data matched!",
    toast_hltb_unlinked: "🗑 Match unlinked",
    toast_hltb_fetch_failed: "⚠️ Failed to fetch HLTB data",
    hltb_matched_label: "HowLongToBeat Match",
    hltb_dlc_matched_label: "DLC Match",
    reset_name: "Reset Name",
    hltb_match_optional: "HowLongToBeat Match (Optional)",
    hltb_searching: "Searching...",
    hltb_select_hint: "Click a game to match it.",
    hltb_status_matched: "Matched",
    hltb_rating: "Rating",
    tt_rating_badge: "Review Score (Click to View Reviews)",
    tt_metacritic: "Metacritic Ratings (Metascore / User Score) - Click to open Metacritic page",
    tt_ign: "IGN Score (Click to open IGN review search)",
    tt_opencritic: "OpenCritic Score (Average / Recommended Percent) - Click to open OpenCritic page",

    // Tooltips
    tt_settings: "Configure global settings and preferences",
    tt_browse_exe: "Select the game executable (.exe) file from your computer",
    tt_update_ready: "Update ready! Click to install and restart.",
    tt_min: "Minimize window",
    tt_max: "Maximize or restore window size",
    tt_close: "Close application",
    tt_add_game: "Add a new game to library for tracking",
    tt_sidebar_collapse: "Collapse sidebar",
    tt_sidebar_expand: "Expand sidebar",
    tt_delete_game: "Delete selected game and all session data",
    tt_start: "Start tracking play time",
    tt_pause: "Temporarily pause the timer",
    tt_stop: "End current session and save to history",
    tt_select_dlc: "Toggle multi-select mode to delete DLCs/targets",
    tt_add_dlc: "Define a new DLC, expansion, or sub-target for this game",
    tt_select_sessions: "Toggle multi-select mode to delete sessions",
    tt_clear_sessions: "Clear all tracking session history for this game",
    tt_hltb_link: "Open search window to match game with HowLongToBeat data",
    tt_hltb_unlink: "Remove HowLongToBeat match for this game",

    manual_session_add_btn: "＋ Add Session",
    add_session_modal_title: "Add Manual Session",
    edit_session_modal_title: "Edit Session",
    session_date_label: "Date",
    session_time_label: "Time",
    session_duration_label: "Play Duration",
    duration_hours_placeholder: "Hours",
    duration_minutes_placeholder: "Minutes",
    duration_seconds_placeholder: "Seconds",
    target_label: "Target (Overall / DLC)",
    toast_err_session_duration: "⚠️ Please enter a valid duration (at least 1 second)",
    toast_manual_session_added: "✅ Manual session added successfully!",
    toast_session_updated: "✅ Session updated successfully!",
    tt_add_session: "Add a manual session",
    tt_edit_session: "Edit session",
    session_note_label: "Note (Optional)",
    session_note_add_label: "Add New Note",
    session_note_edit_label: "Edit Note",
    session_note_placeholder: "Add a short note about this session...",
    session_note_modal_title: "Session Notes",
    session_note_add_btn: "Add Note",
    session_note_close_btn: "Close",
    session_note_clear: "Clear All",
    session_note_existing_hint: "COUNT existing notes will be kept (you can append another)",
    tt_session_note: "Manage session notes",
    toast_session_note_saved: "✅ Session note saved",
    toast_session_note_added: "✅ Session note added",
    toast_session_note_cleared: "🗑 Session note deleted",
    toast_session_notes_cleared: "🗑 All session notes deleted",
    color_picker_title: "Choose Accent Color",
    color_picker_brightness: "Brightness",
    color_picker_presets: "Quick Colors",
    color_picker_auto_cover: "Cover Color (Auto)",
    color_picker_reset_cover: "Reset to Cover Color",
    color_picker_reset_default: "Reset to Default",
    color_picker_revert_original: "Revert to original color",

    // In-Game Overlay
    tt_overlay_toggle: "Toggle In-Game Overlay",
    settings_tab_general: "General",
    settings_tab_overlay: "In-Game Overlay",
    overlay_preview_title: "Live Preview",
    overlay_preview_running: "Running",
    overlay_preview_paused: "Paused",
    overlay_preview_idle: "Stopped",
    overlay_section_activation: "Activation & Visibility",
    overlay_enabled_label: "Enable in-game overlay (HUD)",
    overlay_enabled_hint: "Shows a lightweight always-on-top HUD so you can see whether the timer is running or paused.",
    overlay_visibility_label: "Visibility Mode",
    overlay_vis_active: "Active Session Only",
    overlay_vis_always: "Always Visible",
    overlay_hotkey_label: "Toggle with global shortcut",
    overlay_hotkey_change: "Change",
    overlay_hotkey_listening: "Press keys… (Esc: Cancel)",
    overlay_hotkey_reset: "Reset to default (Ctrl+Shift+O)",
    overlay_hotkey_hint: "Use Ctrl or Alt with a key (e.g. Ctrl+Shift+O), or F2–F12 on its own.",
    overlay_hotkey_ok: "✓ Shortcut is available",
    overlay_hotkey_warn_gamer: "⚠️ May conflict with NVIDIA / AMD / Steam overlay, but you can still use it.",
    overlay_hotkey_err_invalid: "Unsupported key combination.",
    overlay_hotkey_err_win_key: "Shortcuts with the Windows key are reserved by the OS.",
    overlay_hotkey_err_system: "This shortcut is reserved by Windows or fullscreen games (e.g. Alt+F4, Alt+Tab, Alt+Enter).",
    overlay_hotkey_err_common: "Blocked to avoid breaking common editing/browser shortcuts (e.g. Ctrl+C, Ctrl+V).",
    overlay_hotkey_err_modifier: "Use Ctrl/Alt with a key, or F2–F12 alone, to avoid breaking typing and game controls.",
    overlay_hotkey_err_in_use: "This shortcut is already in use by another application. Try a different combination.",
    overlay_section_position: "Position",
    overlay_position_label: "Screen Anchor",
    overlay_pos_top_left: "Top Left",
    overlay_pos_top_center: "Top Center",
    overlay_pos_top_right: "Top Right",
    overlay_pos_middle_left: "Middle Left",
    overlay_pos_middle_right: "Middle Right",
    overlay_pos_bottom_left: "Bottom Left",
    overlay_pos_bottom_center: "Bottom Center",
    overlay_pos_bottom_right: "Bottom Right",
    overlay_pos_custom: "Custom Position",
    overlay_display_label: "Display",
    overlay_display_primary: "Primary Display",
    overlay_offset_x_label: "Horizontal Margin",
    overlay_offset_y_label: "Vertical Margin",
    overlay_drag_btn: "Drag on Screen to Position",
    overlay_drag_btn_active: "Lock Position (Done)",
    overlay_custom_coords_none: "No custom position set yet",
    overlay_section_appearance: "Scale, Opacity & Font",
    overlay_scale_label: "Scale",
    overlay_opacity_label: "Overall Opacity",
    overlay_bg_opacity_label: "Background Opacity",
    overlay_bg_opacity_hint: "Set to <strong>0%</strong> for frameless floating text like MSI Afterburner.",
    overlay_font_label: "Font Family",
    overlay_section_colors: "Colors",
    overlay_presets_label: "Theme Presets",
    overlay_color_text: "Text",
    overlay_color_running: "Running",
    overlay_color_paused: "Paused",
    overlay_section_content: "Content",
    overlay_timer_mode_label: "Timer Mode",
    overlay_timer_session: "Current Session",
    overlay_timer_total: "Total Playtime",
    overlay_timer_mode_hint: "Current Session shows only this session; Total Playtime adds live time onto the selected game/DLC total.",
    overlay_show_status_label: "Show status label (LIVE / PAUSED)",
    overlay_show_game_label: "Show game name",
    overlay_fullscreen_tip: "For the HUD to stay on top of games, use <strong>Borderless Windowed</strong> display mode in your game settings.",
    toast_overlay_enabled: "🟢 In-game overlay enabled",
    toast_overlay_disabled: "⚫ In-game overlay disabled",
    overlay_reset_btn: "Reset Overlay Settings",
    toast_overlay_reset: "🔄 Overlay settings reset to defaults",
    settings_single_reset_btn: "Reset to Default",
    settings_single_reset_hint: "Tip: Right-click any setting to reset it (double-click also works on sliders).",
    toast_setting_reset: "🔄 Setting reset to default"
  }
};

function applyLanguage() {
  const lang = settings.lang || 'tr';
  document.documentElement.lang = lang;
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.tr;

  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    if (dict[key]) el.innerHTML = dict[key];
  });

  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const key = el.dataset.i18nTitle;
    if (dict[key]) el.title = dict[key];
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.dataset.i18nPlaceholder;
    if (dict[key]) el.placeholder = dict[key];
  });

  const langSelect = $('langSelect');
  if (langSelect) langSelect.value = lang;

  const scanBtn = $('scanBtn');
  if (scanBtn && !scanBtn.classList.contains('loading')) {
    const isScanAgain = scanBtn.innerHTML.includes('Yeniden') || scanBtn.innerHTML.includes('Again');
    scanBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M3 7V5a2 2 0 0 1 2-2h2"></path><path d="M17 3h2a2 2 0 0 1 2 2v2"></path><path d="M21 17v2a2 2 0 0 1-2 2h-2"></path><path d="M7 21H5a2 2 0 0 1-2-2v-2"></path><line x1="7" y1="12" x2="17" y2="12"></line></svg> ` + (isScanAgain ? dict.scan_btn_again : dict.scan_btn_idle);
  }

  if (isElectron && window.electronAPI.setLanguage) {
    window.electronAPI.setLanguage(lang);
  }

  const btnCheckUpdate = $('btnCheckUpdate');
  if (btnCheckUpdate) {
    if (window.updateDownloadedState) {
      btnCheckUpdate.innerHTML = dict.update_btn_restart;
    } else {
      btnCheckUpdate.innerHTML = dict.check_updates;
    }
  }

  renderUpdateStatus();
  if (typeof syncOverlayStatus === 'function') syncOverlayStatus();
  if (typeof window !== 'undefined' && typeof window.refreshOverlaySettingsI18n === 'function') {
    window.refreshOverlaySettingsI18n();
  }
}

function renderUpdateStatus() {
  const btnCheckUpdate = $('btnCheckUpdate');
  const updateStatusText = $('updateStatusText');
  const btnUpdate = $('btnUpdate');

  if (btnUpdate) {
    btnUpdate.classList.toggle('hidden', !window.lastUpdateStatus || window.lastUpdateStatus.status !== 'downloaded');
  }

  if (!updateStatusText || !window.lastUpdateStatus) return;

  const lang = settings.lang || 'tr';
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.tr;

  switch (window.lastUpdateStatus.status) {
    case 'checking':
      updateStatusText.textContent = dict.update_checking;
      if (btnCheckUpdate) btnCheckUpdate.disabled = true;
      break;
    case 'available':
      updateStatusText.textContent = dict.update_available.replace('vVERSION', window.lastUpdateStatus.version);
      if (btnCheckUpdate) btnCheckUpdate.disabled = true;
      break;
    case 'not-available':
      updateStatusText.textContent = dict.update_not_available;
      if (btnCheckUpdate) btnCheckUpdate.disabled = false;
      break;
    case 'downloading':
      updateStatusText.textContent = dict.update_downloading.replace('%PERCENT%', window.lastUpdateStatus.percent + '%');
      if (btnCheckUpdate) btnCheckUpdate.disabled = true;
      break;
    case 'installing':
      updateStatusText.textContent = dict.update_installing;
      if (btnCheckUpdate) {
        btnCheckUpdate.disabled = true;
        btnCheckUpdate.textContent = dict.update_btn_installing;
      }
      break;
    case 'downloaded':
      window.updateDownloadedState = true;
      updateStatusText.textContent = dict.update_downloaded;
      if (btnCheckUpdate) {
        btnCheckUpdate.disabled = false;
        btnCheckUpdate.textContent = dict.update_btn_restart;
      }
      break;
    case 'error':
      updateStatusText.textContent = dict.update_error.replace('MSG', window.lastUpdateStatus.message ? window.lastUpdateStatus.message.split('\n')[0] : 'Unknown error');
      if (btnCheckUpdate) {
        btnCheckUpdate.disabled = false;
        btnCheckUpdate.textContent = dict.check_updates;
      }
      break;
  }
}

if (typeof module !== 'undefined') {
  module.exports = { TRANSLATIONS, applyLanguage };
}
