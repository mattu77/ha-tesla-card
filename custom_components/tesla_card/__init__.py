"""Tesla Card.

Serves a dashboard card for a Tesla Model 3 tracked by TeslaMate (its MQTT
entities): a 3D model you can orbit that shows open doors, windows, trunk,
frunk and charge port and spins its wheels while driving, plus the battery,
charging, climate, tires and location in the style of the other cards.

The 3D model is not part of this integration (see README); the card loads it
from /local/ by default. Three.js (MIT) is served from ./frontend/vendor.

Set up from the UI it also adds a "Body color" text entity, so the paint
colour picked in the card is the same on every device.
"""
from __future__ import annotations

from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration

from .card_loader import async_register_card, async_remove_card
from .const import CARD_FILE, CARD_URL, DOMAIN, VENDOR_URL

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
PLATFORMS = [Platform.TEXT]


async def _async_prepare(hass: HomeAssistant) -> None:
    """Serve three.js and the card, and load the card in the frontend (once)."""
    if hass.data.get(DOMAIN):
        return
    hass.data[DOMAIN] = True
    base = Path(__file__).parent / "frontend"
    # file names carry the library version, so the browser may cache them for good
    await hass.http.async_register_static_paths([StaticPathConfig(VENDOR_URL, str(base / "vendor"), True)])
    integration = await async_get_integration(hass, DOMAIN)
    await async_register_card(hass, DOMAIN, CARD_URL, base / CARD_FILE, str(integration.version))


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up from configuration.yaml (the key alone serves the card)."""
    if DOMAIN in config:
        await _async_prepare(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up from the UI: the card plus the body colour entity."""
    await _async_prepare(hass)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """The card stays loaded until Home Assistant restarts."""
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Drop the card's dashboard resource when the last entry is deleted."""
    others = [e for e in hass.config_entries.async_entries(DOMAIN) if e.entry_id != entry.entry_id]
    if not others:
        await async_remove_card(hass, CARD_URL)
