project_name: "f5networks_holistic"

# ---------------------------------------------------------------------------
# F5 Holistic Search Pulse: the branded data app (Looker extension).
# Source:  apps/f5-holistic-search/        (npm run build)
# Bundle:  extensions/f5_holistic_search.js (committed; Looker serves it from this repo)
#
# Open it at /extensions/f5networks_holistic::f5_holistic_search_pulse/
# or add it as an extension tile on a dashboard (like DEPT Cross-Client Pulse).
#
# Entitlements, least privilege:
#   run_inline_query  every tile query (model f5networks_holistic, explore holistic_search)
#   me                who is looking (reserved for per-user defaults)
#   new_window        "Open the classic LookML dashboard" link
# ---------------------------------------------------------------------------
application: f5_holistic_search_pulse {
  label: "F5 · Holistic Search Pulse"
  file: "extensions/f5_holistic_search.js"
  mount_points: {
    standalone: yes
    dashboard_tile: yes
    dashboard_vis: no
  }
  entitlements: {
    core_api_methods: ["run_inline_query", "me"]
    navigation: yes
    new_window: yes
    use_embeds: no
    local_storage: no
  }
}
