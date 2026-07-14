const db = require('../config/db');
const bcrypt = require('bcryptjs');

// @route   GET /api/users
// @desc    Get all staff/managers (accessible only by Owner)
// @access  Private (Owner only)
exports.getUsers = async (req, res) => {
  try {
    const [users] = await db.query(
      "SELECT id, username, email, role, created_at FROM users WHERE role = 'manager' ORDER BY created_at DESC"
    );
    res.json(users);
  } catch (err) {
    console.error('Get Users Error:', err);
    res.status(500).json({ message: 'Server error retrieving users' });
  }
};

// @route   POST /api/users
// @desc    Create a new gym manager (accessible only by Owner)
// @access  Private (Owner only)
exports.createUser = async (req, res) => {
  const { username, password, email, role } = req.body;

  if (!username || !password || !email || !role) {
    return res.status(400).json({ message: 'Please enter all fields' });
  }

  if (role !== 'manager') {
    return res.status(400).json({ message: 'Only manager accounts can be created through this portal' });
  }

  try {
    // Check if user already exists
    const [existingUsers] = await db.query(
      'SELECT * FROM users WHERE username = ? OR email = ?',
      [username, email]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ message: 'User already exists with this username or email' });
    }

    // Insert user into DB (storing plain text password as requested)
    const [result] = await db.query(
      'INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)',
      [username, password, email, role]
    );

    res.status(201).json({
      id: result.insertId,
      username,
      email,
      role
    });
  } catch (err) {
    console.error('Create User Error:', err);
    res.status(500).json({ message: 'Server error creating user' });
  }
};

// @route   PUT /api/users/:id
// @desc    Update a manager user details (accessible only by Owner)
// @access  Private (Owner only)
exports.updateUser = async (req, res) => {
  const userId = req.params.id;
  const { username, email, password } = req.body;

  if (!username || !email) {
    return res.status(400).json({ message: 'Username and email are required' });
  }

  try {
    const [users] = await db.query('SELECT * FROM users WHERE id = ?', [userId]);
    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    let query = 'UPDATE users SET username = ?, email = ?';
    const params = [username, email];

    if (password) {
      query += ', password = ?';
      params.push(password);
    }

    query += ' WHERE id = ?';
    params.push(userId);

    await db.query(query, params);

    res.json({
      id: userId,
      username,
      email,
      role: users[0].role
    });
  } catch (err) {
    console.error('Update User Error:', err);
    res.status(500).json({ message: 'Server error updating user' });
  }
};

// @route   DELETE /api/users/:id
// @desc    Delete a manager user (accessible only by Owner)
// @access  Private (Owner only)
exports.deleteUser = async (req, res) => {
  const userId = req.params.id;
  try {
    const [users] = await db.query('SELECT * FROM users WHERE id = ?', [userId]);
    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (users[0].role === 'owner') {
      return res.status(400).json({ message: 'Cannot delete owner account' });
    }

    await db.query('DELETE FROM users WHERE id = ?', [userId]);
    res.json({ message: 'User deleted successfully', id: userId });
  } catch (err) {
    console.error('Delete User Error:', err);
    res.status(500).json({ message: 'Server error deleting user' });
  }
};
