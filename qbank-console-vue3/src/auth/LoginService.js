import {TokenLogin} from "./TokenLogin.js";
import {AdminService} from "./AdminService.js";

export class LoginService {
    async getStatusAutoLogin() {
        // The refresh credential is HttpOnly and cannot be probed in JS storage.
        // Validate an in-memory access token or bootstrap from the browser cookie.
        const tokenLogin = new TokenLogin();
        const adminService = new AdminService();
        return Boolean(await adminService.getDataToAutoLoginAccessToken(tokenLogin));
    }
}
