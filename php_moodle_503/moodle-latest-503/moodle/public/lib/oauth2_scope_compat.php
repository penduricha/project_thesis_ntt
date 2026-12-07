<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Fallback interface/trait stubs for League\OAuth2\Server scope entities when Composer vendor/ is absent.
 *
 * Moodle's REST v2 router instantiates #[scopeset] attributes for every route even on cookie-authenticated
 * browser requests (e.g. saving drawer preferences). When `league/oauth2-server` is not installed via
 * Composer, `abstract_scope` would otherwise trigger a fatal error. OAuth2 authentication itself remains
 * gated by `\core\composer::get_package_status('league/oauth2-server')->installed`.
 *
 * @package    core
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace League\OAuth2\Server\Entities {
    if (!interface_exists(ScopeEntityInterface::class)) {
        interface ScopeEntityInterface extends \JsonSerializable {
            /**
             * Get the scope identifier.
             *
             * @return string
             */
            public function getIdentifier(): string;
        }
    }
}

namespace League\OAuth2\Server\Entities\Traits {
    if (!trait_exists(ScopeTrait::class)) {
        trait ScopeTrait {
            /**
             * Serialize the scope entity to JSON.
             *
             * @return mixed
             */
            public function jsonSerialize(): mixed {
                return $this->getIdentifier();
            }
        }
    }
}
