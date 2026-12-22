!ifndef WINDOCKER_PRIVACY_PAGE_INCLUDED
!define WINDOCKER_PRIVACY_PAGE_INCLUDED
!include nsDialogs.nsh

Var WindockerPrivacyCheckbox

LangString WindockerPrivacyTitle 1033 "Privacy"
LangString WindockerPrivacyTitle 1034 "Privacidad"
LangString WindockerPrivacyTitle 1036 "Confidentialité"
LangString WindockerPrivacySubtitle 1033 "Optional connections and your preferences"
LangString WindockerPrivacySubtitle 1034 "Conexiones opcionales y tus preferencias"
LangString WindockerPrivacySubtitle 1036 "Connexions facultatives et préférences"
LangString WindockerPrivacyBody 1033 "Windocker has no analytics or telemetry. Updates contact GitHub. AI usage reads client credentials locally and authenticates only with its provider.$\r$\n$\r$\nWeather is enabled by default and needs a city or Windows location permission. Approximate coordinates go to Open-Meteo, or MET Norway as a backup; city lookup may use BigDataCloud. Selected wallpapers download from GitHub. These services see your IP.$\r$\n$\r$\nPreferences and caches stay on your PC. Optional connections can be disabled in Settings. Updates preserve existing choices."
LangString WindockerPrivacyBody 1034 "Windocker no tiene analítica ni telemetría. Las actualizaciones consultan GitHub. El uso de IA lee credenciales locales y se autentica solo con su proveedor.$\r$\n$\r$\nEl clima está activo por defecto y necesita una ciudad o permiso de ubicación de Windows. Envía coordenadas aproximadas a Open-Meteo, o MET Norway como respaldo; buscar la ciudad puede usar BigDataCloud. Los fondos elegidos se descargan de GitHub. Estos servicios reciben tu IP.$\r$\n$\r$\nAjustes y cachés quedan en tu PC. Puedes desactivar estas conexiones en Ajustes. Las actualizaciones conservan tus preferencias."
LangString WindockerPrivacyBody 1036 "Windocker n'a ni analyse ni télémétrie. Les mises à jour consultent GitHub. L'usage IA lit les identifiants locaux et s'authentifie uniquement auprès du fournisseur concerné.$\r$\n$\r$\nLa météo est activée par défaut et nécessite une ville ou l'autorisation de localisation Windows. Les coordonnées approximatives vont à Open-Meteo, ou MET Norway en secours ; la ville peut être recherchée via BigDataCloud. Les fonds choisis viennent de GitHub. Ces services voient votre IP.$\r$\n$\r$\nRéglages et caches restent sur votre PC. Ces connexions se désactivent dans Paramètres. Les choix existants sont conservés."
LangString WindockerPrivacyLink 1033 "Full privacy policy and service policies"
LangString WindockerPrivacyLink 1034 "Política completa y políticas de los servicios"
LangString WindockerPrivacyLink 1036 "Politique complète et politiques des services"
LangString WindockerPrivacyOfflineLabel 1033 "Disable update checks, AI usage and weather on first launch"
LangString WindockerPrivacyOfflineLabel 1034 "Desactivar consultas de actualizaciones, uso de IA y clima al iniciar"
LangString WindockerPrivacyOfflineLabel 1036 "Désactiver les recherches de mises à jour, l'usage IA et la météo au démarrage"
LangString WindockerPrivacyExisting 1033 "An existing configuration was found. Change these choices in Settings."
LangString WindockerPrivacyExisting 1034 "Ya existe una configuración. Cambia estas opciones desde Ajustes."
LangString WindockerPrivacyExisting 1036 "Une configuration existe déjà. Modifiez ces choix dans Paramètres."

Function WindockerPrivacyPage
  IfSilent 0 +2
    Abort
  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "$(WindockerPrivacyTitle)" "$(WindockerPrivacySubtitle)"
  nsDialogs::Create 1018
  Pop $R0
  ${If} $R0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 58% "$(WindockerPrivacyBody)"
  Pop $R0
  ${NSD_CreateLink} 0 62% 100% 8% "$(WindockerPrivacyLink)"
  Pop $R0
  ${NSD_OnClick} $R0 WindockerOpenPrivacyPolicy
  ${NSD_CreateCheckbox} 0 74% 100% 12% "$(WindockerPrivacyOfflineLabel)"
  Pop $WindockerPrivacyCheckbox
  ; A settings folder from before the Windocker name counts as existing:
  ; the app migrates it on first launch.
  ${If} ${FileExists} "$APPDATA\Windocker\config.json"
  ${OrIf} ${FileExists} "$APPDATA\Muelle\config.json"
    EnableWindow $WindockerPrivacyCheckbox 0
    ${NSD_CreateLabel} 0 87% 100% 12% "$(WindockerPrivacyExisting)"
    Pop $R0
  ${ElseIf} $WindockerPrivacyOffline = 1
    ${NSD_SetState} $WindockerPrivacyCheckbox ${BST_CHECKED}
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function WindockerPrivacyLeave
  ${NSD_GetState} $WindockerPrivacyCheckbox $WindockerPrivacyOffline
FunctionEnd

Function WindockerOpenPrivacyPolicy
  Pop $R0
  ExecShell "open" "https://github.com/temidayoxyz/windocker"
FunctionEnd
!endif
