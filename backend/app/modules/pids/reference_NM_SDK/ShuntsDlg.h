#pragma once


// CShuntsDlg dialog

class CShuntsDlg : public CDialog
{
	DECLARE_DYNAMIC(CShuntsDlg)

public:
	CShuntsDlg(int nDevice, CWnd* pParent = NULL);   // standard constructor
	virtual ~CShuntsDlg();

// Dialog Data
	enum { IDD = IDD_SHUNTS };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support

	DECLARE_MESSAGE_MAP()
public:
	int m_nDevice;
	CSpinButtonCtrl m_spnDevice;
	int GetDevice(void) { return m_nDevice; }
	CString m_szShunts;
	DWORD64 GetShunts(void);
	virtual BOOL OnInitDialog();
	afx_msg void OnBnClickedSet();
};
