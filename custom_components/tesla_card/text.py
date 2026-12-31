"""Body colour of the 3D car, shared by every device that shows the card."""
from __future__ import annotations

from homeassistant.components.text import TextEntity, TextMode
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity

from .const import DEFAULT_COLOR, DOMAIN


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    add([BodyColorText(entry)])


class BodyColorText(TextEntity, RestoreEntity):
    _attr_has_entity_name = True
    _attr_translation_key = "body_color"
    _attr_icon = "mdi:palette"
    _attr_mode = TextMode.TEXT
    _attr_pattern = r"^#[0-9a-fA-F]{6}$"
    _attr_native_min = 7
    _attr_native_max = 7

    def __init__(self, entry: ConfigEntry) -> None:
        self._attr_unique_id = f"{entry.entry_id}_body_color"
        self._attr_native_value = DEFAULT_COLOR
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, entry.entry_id)}, name="Tesla card",
                                            manufacturer="ha-tesla-card", model="3D car")

    async def async_added_to_hass(self) -> None:
        last = await self.async_get_last_state()
        if last and last.state and last.state.startswith("#") and len(last.state) == 7:
            self._attr_native_value = last.state.lower()

    async def async_set_value(self, value: str) -> None:
        self._attr_native_value = value.lower()
        self.async_write_ha_state()
