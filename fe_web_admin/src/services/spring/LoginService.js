import {TokenLogin} from "@/model/TokenLogin.js";
import {AdminService} from "@/services/spring/AdminService.js";

export class LoginService {
    async getStatusAutoLogin() {
        // The HttpOnly cookie cannot be inspected by JavaScript. Ask the server
        // to rotate/validate it on every bootstrap instead of probing storage.
        const tokenLogin = new TokenLogin();
        const adminService = new AdminService();
        return Boolean(await adminService.getDataToAutoLoginAccessToken(tokenLogin));
    }
}
