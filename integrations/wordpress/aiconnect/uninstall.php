<?php
/**
 * Runs when the plugin is deleted from the Plugins page: removes the setting it saved. The MCP server's request
 * counters are transients and expire on their own.
 *
 * @package AIConnect
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'aiconnect_site_key' );
