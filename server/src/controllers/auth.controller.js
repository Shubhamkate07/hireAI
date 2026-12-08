
const authService = require('../services/auth.service');
const userModel   = require('../models/user.model');
const ApiResponse = require('../utils/ApiResponse');
const ApiError    = require('../utils/ApiError');
const config      = require('../config/env.config');

// Only mark cookies `Secure` when the request actually arrived over HTTPS
// (or when explicitly forced via COOKIE_SECURE=true). Setting `secure: true`
// unconditionally in NODE_ENV=production breaks logins on plain HTTP EC2 IPs
// because browsers refuse to store Secure cookies over http://.
const isSecureRequest = (req) => {
   if (process.env.COOKIE_SECURE === 'true') return true;
   if (process.env.COOKIE_SECURE === 'false') return false;
   return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
};

const getCookieOptions = (req, maxAge) => ({
   httpOnly: true,
   secure: isSecureRequest(req),
   sameSite: "strict",
   ...(maxAge !== undefined ? { maxAge } : {})
});

const register = async (req,res,next)=>{
try{
    const {name, email, password, role} = req.body;

    const user = await authService.registerUser(name, email, password, role);

    return res.status(201).json(
        new ApiResponse(
        201,
        user,
        "User Registered Successfully"
        )
    )
}catch(err){
    next(err);
}
}


const login = async (req,res,next)=>{
  try{
     const {email, password} = req.body;

   const result = await authService.loginUser(email, password);

   res.cookie(
      "accessToken",
      result.accessToken,
      getCookieOptions(req, config.jwt.accessMaxAgeMs)
    );

    res.cookie(
      "refreshToken",
      result.refreshToken,
      getCookieOptions(req, config.jwt.refreshMaxAgeMs)
    );


   // Only return user data — tokens are in httpOnly cookies
   // and must never be exposed in the response body
   return res.status(200).json(
    new ApiResponse(
    200,
    { user: result.user },
    "Login Successful"
    )
   )
  }catch(err){
    next(err)
  }
};

const refreshToken = async (req,res,next)=>{
   try{

      // Token is stored in an httpOnly cookie — never in the request body.
      // Postman: after calling /login, Postman's cookie jar stores the cookie
      // automatically and sends it with every subsequent request.
      const refreshToken = req.cookies.refreshToken;

      const result =
         await authService
         .refreshAccessToken(
            refreshToken
         );


      res.cookie(
         "accessToken",
         result.accessToken,
         getCookieOptions(req, config.jwt.accessMaxAgeMs)
      );

      if (result.refreshToken) {
         res.cookie(
            "refreshToken",
            result.refreshToken,
            getCookieOptions(req, config.jwt.refreshMaxAgeMs)
         );
      }

      return res.status(200).json(
         new ApiResponse(
            200,
            {},
            "New Access Token Generated"
         )
      );

   }catch(err){
      next(err);
   }
};

const logout = async (req,res,next)=>{

   try{

      const refreshToken =
         req.cookies.refreshToken;

      if (refreshToken) {
         try {
            await authService.logoutUser(
               refreshToken
            );
         } catch (err) {
            // Continue to clear cookies even if DB delete fails
         }
      }

      res.clearCookie(
         "accessToken",
         getCookieOptions(req)
      );

      res.clearCookie(
         "refreshToken",
         getCookieOptions(req)
      );

      return res.status(200).json(
         new ApiResponse(
            200,
            {},
            "Logout Successful"
         )
      );

   }catch(err){

      res.clearCookie(
         "accessToken",
         getCookieOptions(req)
      );

      res.clearCookie(
         "refreshToken",
         getCookieOptions(req)
      );

      next(err);

   }

};

const getMe =
 async(req,res,next)=>{

   try{

      const user =
         await userModel
         .findUserById(
            req.user.id
         );

         if(!user){
         throw new ApiError(
            404,
            "User not found"
         );
      }

      delete user.password_hash;

      return res.status(200).json(
         new ApiResponse(
            200,
            user,
            "Current User"
         )
      );

   }catch(err){

      next(err);

   }

};

module.exports = {
    register,
    login,
    refreshToken,
    logout,
    getMe
};